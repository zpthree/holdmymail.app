import { ObjectId } from "mongodb";
import { emails, users, senders, tags, links, digests } from "../db";
import type { DigestDoc, FollowedFeed } from "../db/types";
import { buildDigestHtml, buildDigestSummaryHtml, type DigestLink } from "../emails/digest";
import { hasActiveSubscription } from "../billing/subscription";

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

export function deliverDueEmails(): Promise<{
  due: number;
  delivered: number;
}> {
  const run = digestQueue.then(
    () => deliverDueEmailsInner(),
    () => deliverDueEmailsInner(),
  );
  digestQueue = run;
  return run;
}

const SENDING_RECONCILE_GRACE_MS = 2 * 60_000;

async function checkPostmarkSent(
  digestId: string,
  token: string,
): Promise<"sent" | "not_sent" | "unknown"> {
  try {
    const res = await fetch(
      `https://api.postmarkapp.com/messages/outbound?count=1&offset=0&metadata_digestId=${encodeURIComponent(digestId)}`,
      {
        headers: {
          Accept: "application/json",
          "X-Postmark-Server-Token": token,
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return "unknown";
    const data = (await res.json().catch(() => null)) as { TotalCount?: number } | null;
    if (typeof data?.TotalCount !== "number") return "unknown";
    return data.TotalCount > 0 ? "sent" : "not_sent";
  } catch {
    return "unknown";
  }
}

async function sendPreparedDigest(
  digest: Pick<DigestDoc, "emailIds" | "subject" | "summaryHtml" | "deliveryState"> & { _id: ObjectId },
  to: string,
  token: string,
) {
  const { _id: id, emailIds, subject, summaryHtml } = digest;
  if (digest.deliveryState !== "accepted") {
    if (!summaryHtml) throw new Error("Missing digest summary");
    await digests.markSending(id);
    const response = await fetch("https://api.postmarkapp.com/email", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": token,
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        From: "Hold My Mail <digest@holdmymail.app>",
        To: to,
        Subject: subject,
        HtmlBody: summaryHtml,
        MessageStream: "outbound",
        Metadata: { digestId: id.toHexString() },
      }),
    });
    if (!response.ok) {
      await digests.markPending(id);
      throw new Error(`Postmark send failed (${response.status}): ${await response.text()}`);
    }
    await digests.markAccepted(id);
  }
  await emails.markEmailsDelivered(emailIds);
  await digests.finishDelivery(id);
}

async function deliverDueEmailsInner(): Promise<{
  due: number;
  delivered: number;
}> {
  const due = await emails.getDueEmails();
  if (due.length === 0) return { due: 0, delivered: 0 };

  const byUser = new Map<string, typeof due>();
  for (const email of due) {
    if (email.delivered) continue;
    if (!byUser.has(email.userId)) byUser.set(email.userId, []);
    byUser.get(email.userId)!.push(email);
  }

  const postmarkToken = process.env.POSTMARK_SERVER_TOKEN;
  if (!postmarkToken) {
    throw new Error("POSTMARK_SERVER_TOKEN environment variable is required");
  }

  let totalDelivered = 0;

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

      const pending = await digests.pendingByUser(userId);
      if (pending) {
        const dueIds = new Set(userEmails.map((email) => email._id));
        if (pending.deliveryState === "accepted") {
          await sendPreparedDigest(pending, to, postmarkToken);
          totalDelivered += pending.emailIds.filter((id) => dueIds.has(id)).length;
          continue;
        }
        if (pending.deliveryState === "sending") {
          const outcome = await checkPostmarkSent(pending._id.toHexString(), postmarkToken);
          if (outcome === "sent") {
            await digests.markAccepted(pending._id);
            await emails.markEmailsDelivered(pending.emailIds);
            await digests.finishDelivery(pending._id);
            totalDelivered += pending.emailIds.filter((id) => dueIds.has(id)).length;
            continue;
          }
          const elapsed = Date.now() - (pending.sendAttemptedAt ?? pending.sentAt);
          if (outcome !== "not_sent" || elapsed < SENDING_RECONCILE_GRACE_MS) {
            console.warn(
              `[digest] Deferring retry for user ${userId}: digest ${pending._id.toHexString()} outcome is ${outcome}`,
            );
            continue;
          }
        }
        // Unsent pending (or confirmed-unsent sending) archive: supersede and rebuild
        // fresh so links hidden since the original attempt are never published.
        await digests.supersede(pending._id);
      }
      const senderIds = [
        ...new Set(userEmails.map((e) => e.senderId).filter(Boolean)),
      ] as string[];
      const senderTagMap = new Map<string, string[]>();

      for (const senderId of senderIds) {
        const sender = await senders.getById(senderId);
        if (!sender || sender.userId !== userId || !sender.tagIds?.length)
          continue;
        const tagNames: string[] = [];
        for (const tagId of sender.tagIds) {
          const tag = await tags.getById(tagId);
          if (tag && tag.userId === userId) tagNames.push(tag.name);
        }
        if (tagNames.length > 0) senderTagMap.set(senderId, tagNames);
      }

      const digestEmails = userEmails.map((e) => ({
        _id: e._id,
        subject: e.subject,
        read: Boolean(e.read),
        fromName: e.fromName,
        fromEmail: e.fromEmail,
        date: e.date,
        tags: e.senderId ? (senderTagMap.get(e.senderId) ?? []) : [],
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

      const freq = user.digestFrequency || "";
      const freqCap =
        freq && freq !== "none"
          ? freq.charAt(0).toUpperCase() + freq.slice(1) + " "
          : "";

      const subject = `Your ${freqCap}Hold My Mail Digest – ${userEmails.length} email${userEmails.length === 1 ? "" : "s"} waiting`;

      const id = new ObjectId();
      const digestId = id.toHexString();
      const emailIds = userEmails.map(email => email._id);
      const htmlBody = buildDigestHtml(digestEmails, new Date(sentAt), digestId, freq, digestLinks, followedLinks);

      let safeTimeZone: string | undefined;
      if (user.timezone) {
        try {
          Intl.DateTimeFormat("en-US", { timeZone: user.timezone });
          safeTimeZone = user.timezone;
        } catch {
          safeTimeZone = undefined;
        }
      }

      const summaryHtml = buildDigestSummaryHtml({
        date: new Date(sentAt), timeZone: safeTimeZone, frequency: freq, digestId,
        emailCount: digestEmails.length, savedLinkCount: digestLinks.length,
        followedLinkCount: followedLinks.length, username: user.username,
      });
      const archive = { _id: id, userId, emailIds, subject, htmlBody, summaryHtml, sentAt, emailCount: emailIds.length };
      await digests.prepare(id, archive);
      await sendPreparedDigest(archive, to, postmarkToken);
      totalDelivered += userEmails.length;
    } catch (err) {
      console.error(`[digest] Failed to deliver digest for user ${userId}:`, err);
    }
  }

  return { due: due.length, delivered: totalDelivered };
}
