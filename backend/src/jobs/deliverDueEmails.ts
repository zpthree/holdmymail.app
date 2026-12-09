import { ObjectId } from "mongodb";
import { sanitizeTimeZone } from "../config";
import { emails, users, tags, links, digests, documents } from "../db";
import type { DigestDoc, FollowedFeed } from "../db/types";
import {
  buildDigestHtml,
  buildDigestSummaryHtml,
  formatDigestSubject,
  type DigestDocument,
  type DigestLink,
} from "../emails/digest";
import { hydrateEmailsWithSourceAndTags } from "../emails/hydrate";
import { hasActiveSubscription } from "../billing/subscription";
import {
  getPostmarkToken,
  postmarkGetJson,
  requirePostmarkToken,
  sendPostmarkEmail,
} from "../postmark";

export async function collectFollowedLinks(
  followedFeeds: FollowedFeed[] | undefined,
  sinceTime: number,
  sentAt: number,
): Promise<DigestLink[]> {
  const followedLinks: DigestLink[] = [];
  const seenLinkIds = new Set<string>();
  const ownerCache = new Map<string, Awaited<ReturnType<typeof users.getById>>>();

  for (const follow of followedFeeds ?? []) {
    let owner = ownerCache.get(follow.userId);
    if (!ownerCache.has(follow.userId)) {
      owner = await users.getById(follow.userId);
      ownerCache.set(follow.userId, owner);
    }
    if (!owner?.linksPublic || !hasActiveSubscription(owner)) continue;

    const filterTags = users.normalizeFollowTags(follow.tags);
    let tagIds: string[] | undefined;
    if (filterTags.length > 0) {
      tagIds = await tags.findIdsByNames(owner._id, filterTags);
      if (tagIds.length === 0) continue;
    }

    const shared = await links.listByUserSince(
      owner._id,
      Math.max(sinceTime, follow.followedAt),
      sentAt,
      { publicOnly: true, tagIds },
    );
    for (const link of shared) {
      if (!/^https?:\/\//i.test(link.url) || seenLinkIds.has(link._id)) continue;
      seenLinkIds.add(link._id);
      followedLinks.push({
        _id: link._id,
        url: link.url,
        title: link.title,
        ogTitle: link.ogTitle,
        ogImage: link.ogImage,
        sharedBy: owner.username,
        createdAt: links.linkDate(link),
      });
    }
  }

  followedLinks.sort((a, b) => b.createdAt - a.createdAt);
  return followedLinks;
}

let digestQueue: Promise<unknown> = Promise.resolve();

export async function drainDigestQueue() {
  await digestQueue.catch(() => {});
}

export function withDigestLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = digestQueue.then(fn, fn);
  digestQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function deliverDueEmails(): Promise<{
  due: number;
  delivered: number;
}> {
  return withDigestLock(deliverDueEmailsInner);
}

const SENDING_RECONCILE_GRACE_MS = 2 * 60_000;

async function checkPostmarkSent(
  digestId: string,
  token: string,
): Promise<"sent" | "not_sent" | "unknown"> {
  try {
    const data = await postmarkGetJson<{ TotalCount?: number }>(
      `/messages/outbound?count=1&offset=0&metadata_digestId=${encodeURIComponent(digestId)}`,
      { token, timeoutMs: 10_000 },
    );
    if (typeof data?.TotalCount !== "number") {
      console.error(`[digest] Postmark outbound lookup returned unexpected payload for digest ${digestId}`);
      return "unknown";
    }
    return data.TotalCount > 0 ? "sent" : "not_sent";
  } catch (err) {
    console.error(`[digest] Postmark outbound lookup failed for digest ${digestId}:`, err);
    return "unknown";
  }
}

async function sendPreparedDigest(
  digest: Pick<
    DigestDoc,
    "emailIds" | "scheduledDocumentIds" | "subject" | "summaryHtml" | "deliveryState" | "sentAt"
  > & { _id: ObjectId },
  to: string,
  token: string,
) {
  const { _id: id, emailIds, scheduledDocumentIds, subject, summaryHtml, sentAt } = digest;
  if (digest.deliveryState !== "accepted") {
    if (!summaryHtml) throw new Error("Missing digest summary");
    const claimed = await digests.markSending(id);
    if (!claimed) {
      throw new Error(`Digest ${id.toHexString()} is no longer pending`);
    }
    const response = await sendPostmarkEmail(
      {
        From: "Hold My Mail <digest@holdmymail.app>",
        To: to,
        Subject: subject,
        HtmlBody: summaryHtml,
        Metadata: { digestId: id.toHexString() },
      },
      { token, timeoutMs: 15_000 },
    );
    if (!response.ok) {
      // Only revert clear 4xx rejections to pending; keep 5xx in "sending"
      // so the next run reconciles via Postmark outbound API before retrying.
      if (response.status >= 400 && response.status < 500) {
        await digests.markPending(id);
      }
      throw new Error(`Postmark send failed (${response.status}): ${await response.text()}`);
    }
    const accepted = await digests.markAccepted(id);
    if (!accepted) {
      throw new Error(`Digest ${id.toHexString()} changed state before markAccepted`);
    }
  }
  await emails.markEmailsDelivered(emailIds);
  if (scheduledDocumentIds?.length) {
    await documents.markDeliveredInDigest(scheduledDocumentIds, sentAt);
  }
  const finished = await digests.finishDelivery(id);
  if (!finished) {
    throw new Error(`Digest ${id.toHexString()} changed state before finishDelivery`);
  }
}

async function reconcilePendingDigests(postmarkToken: string | undefined): Promise<{
  deferredUsers: Set<string>;
  finalizedEmails: number;
}> {
  const deferredUsers = new Set<string>();
  let finalizedEmails = 0;
  const allPending = await digests.listPending();

  for (const pending of allPending) {
    try {
      if (pending.deliveryState === "accepted") {
        await emails.markEmailsDelivered(pending.emailIds);
        if (pending.scheduledDocumentIds?.length) {
          await documents.markDeliveredInDigest(pending.scheduledDocumentIds, pending.sentAt);
        }
        if (await digests.finishDelivery(pending._id)) {
          finalizedEmails += pending.emailIds.length + (pending.scheduledDocumentIds?.length ?? 0);
        }
        continue;
      }
      if (pending.deliveryState === "sending") {
        if (!postmarkToken) {
          deferredUsers.add(pending.userId);
          continue;
        }
        const outcome = await checkPostmarkSent(pending._id.toHexString(), postmarkToken);
        if (outcome === "sent") {
          const accepted = await digests.markAccepted(pending._id);
          if (!accepted) {
            deferredUsers.add(pending.userId);
            continue;
          }
          await emails.markEmailsDelivered(pending.emailIds);
          if (pending.scheduledDocumentIds?.length) {
            await documents.markDeliveredInDigest(pending.scheduledDocumentIds, pending.sentAt);
          }
          if (await digests.finishDelivery(pending._id)) {
            finalizedEmails += pending.emailIds.length + (pending.scheduledDocumentIds?.length ?? 0);
          }
          continue;
        }
        const elapsed = Date.now() - (pending.sendAttemptedAt ?? pending.sentAt);
        if (outcome !== "not_sent" || elapsed < SENDING_RECONCILE_GRACE_MS) {
          console.warn(
            `[digest] Deferring retry for user ${pending.userId}: digest ${pending._id.toHexString()} outcome is ${outcome} (elapsed=${Math.round(elapsed / 1000)}s)`,
          );
          deferredUsers.add(pending.userId);
          continue;
        }
      }
      // Unsent pending (or confirmed-unsent sending) archive: supersede so any
      // still-due emails are rebuilt fresh with current link visibility.
      await digests.supersede(pending._id);
    } catch (err) {
      console.error(
        `[digest] Error reconciling digest ${pending._id.toHexString()} for user ${pending.userId}:`,
        err,
      );
      deferredUsers.add(pending.userId);
    }
  }

  return { deferredUsers, finalizedEmails };
}

async function deliverDueEmailsInner(): Promise<{
  due: number;
  delivered: number;
}> {
  const postmarkToken = getPostmarkToken();
  const { deferredUsers, finalizedEmails } = await reconcilePendingDigests(postmarkToken);

  const [due, dueDocs] = await Promise.all([
    emails.getDueEmails(),
    documents.getDueScheduled(),
  ]);
  if (due.length === 0 && dueDocs.length === 0) {
    return { due: finalizedEmails, delivered: finalizedEmails };
  }

  const byUser = new Map<string, typeof due>();
  for (const email of due) {
    if (email.delivered || deferredUsers.has(email.userId)) continue;
    if (!byUser.has(email.userId)) byUser.set(email.userId, []);
    byUser.get(email.userId)!.push(email);
  }
  for (const doc of dueDocs) {
    if (deferredUsers.has(doc.userId)) continue;
    if (!byUser.has(doc.userId)) byUser.set(doc.userId, []);
  }
  if (byUser.size === 0) {
    return { due: due.length + dueDocs.length + finalizedEmails, delivered: finalizedEmails };
  }

  const requiredPostmarkToken = requirePostmarkToken();

  let totalDelivered = finalizedEmails;

  for (const [userId, userEmails] of byUser) {
    try {
      const user = await users.getById(userId);
      if (!user) continue;
      if (!hasActiveSubscription(user)) {
        console.log(
          `[digest] skipping ${userEmails.length} email(s) for user ${userId} (no active subscription)`,
        );
        continue;
      }

      const to = user.deliveryEmail || user.email;
      console.log(
        `[digest] sending ${userEmails.length} email(s) for user ${userId} to ${to}`,
      );

      const hydratedEmails = await hydrateEmailsWithSourceAndTags(userId, userEmails);
      const digestEmails = hydratedEmails.map((e) => ({
        _id: e._id,
        subject: e.subject,
        read: Boolean(e.read),
        fromName: e.fromName,
        fromEmail: e.fromEmail,
        date: e.date,
        tags: e.tags.map((t) => t.name),
      }));

      const lastDigest = await digests.getLatestByUser(userId);
      const sinceTime = lastDigest?.sentAt ?? 0;
      const sentAt = Date.now();
      const recentLinks = await links.listByUserSince(userId, sinceTime, sentAt, {
        byCreationTime: true,
      });
      const digestLinks: DigestLink[] = recentLinks
        .filter((l) => /^https?:\/\//i.test(l.url))
        .map((l) => ({
          _id: l._id,
          url: l.url,
          title: l.title,
          ogTitle: l.ogTitle,
          ogImage: l.ogImage,
          ogSiteName: l.ogSiteName,
          favicon: l.favicon,
          createdAt: links.linkDate(l),
        }));

      const followedLinks = await collectFollowedLinks(
        user.followedFeeds,
        sinceTime,
        sentAt,
      );

      const recentDocs = await documents.listForDigest(userId, sinceTime, sentAt);
      const digestDocs: DigestDocument[] = recentDocs.map((d) => ({
        _id: d._id,
        title: d.title,
        snippet: documents.stripMarkdownForSnippet(d.body, 180),
        createdAt: d._creationTime,
      }));

      if (userEmails.length === 0 && digestDocs.length === 0) {
        continue;
      }

      const freq = user.digestFrequency || "";
      const subject = formatDigestSubject(userEmails.length, freq, digestDocs.length);

      const id = new ObjectId();
      const digestId = id.toHexString();
      const emailIds = userEmails.map(email => email._id);
      const htmlBody = buildDigestHtml(digestEmails, new Date(sentAt), digestId, freq, digestLinks, followedLinks, digestDocs);

      const safeTimeZone = sanitizeTimeZone(user.timezone);

      const summaryHtml = buildDigestSummaryHtml({
        date: new Date(sentAt), timeZone: safeTimeZone, frequency: freq, digestId,
        emailCount: digestEmails.length, savedLinkCount: digestLinks.length,
        followedLinkCount: followedLinks.length, savedDocumentCount: digestDocs.length,
        username: user.username,
      });
      const scheduledDocIds = recentDocs
        .filter((d) => d.scheduledFor !== undefined)
        .map((d) => d._id);
      const archive = {
        _id: id,
        userId,
        emailIds,
        ...(scheduledDocIds.length > 0 ? { scheduledDocumentIds: scheduledDocIds } : {}),
        subject,
        htmlBody,
        summaryHtml,
        sentAt,
        emailCount: emailIds.length,
      };
      await digests.prepare(id, archive);
      await sendPreparedDigest(archive, to, requiredPostmarkToken);
      totalDelivered += userEmails.length + scheduledDocIds.length;
    } catch (err) {
      console.error(`[digest] Failed to deliver digest for user ${userId}:`, err);
    }
  }

  return { due: due.length + dueDocs.length + finalizedEmails, delivered: totalDelivered };
}
