import { readDigestItems } from "../emails/digestItems";
import { Hono } from "hono";
import { hasActiveSubscription } from "../billing/subscription";
import { digests, emails, links, senders, users } from "../db";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";

type Env = {
  Variables: {
    userId: string;
  };
};

export const digestRoutes = new Hono<Env>();

digestRoutes.use("*", authMiddleware);
digestRoutes.use("*", subscriptionMiddleware);

digestRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const limitParam = c.req.query("limit");

  if (limitParam) {
    const numItems = Math.max(1, Math.min(parseInt(limitParam, 10) || 25, 100));
    const cursor = c.req.query("cursor") || null;
    const result = await digests.paginatedListByUser(userId, numItems, cursor);
    return c.json({
      items: result.page,
      cursor: result.continueCursor,
      hasMore: !result.isDone,
    });
  }

  return c.json(await digests.listByUser(userId));
});

digestRoutes.get("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  const digest = await digests.getById(id);

  if (!digest || digest.userId !== userId) {
    return c.json({ error: "Digest not found" }, 404);
  }

  if (c.req.query("view") === "grouped-items") {
    const { htmlBody, ...summary } = digest;
    const items = readDigestItems(htmlBody || "");
    // Older archives stored link titles and URLs without their preview images.
    const missingByFeed = new Map<string, typeof items.links>();
    for (const link of items.links) {
      if (link.ogImage) continue;
      const feed = link.followed ? link.source.replace(/^Shared by /, "") : "";
      const group = missingByFeed.get(feed);
      if (group) group.push(link);
      else missingByFeed.set(feed, [link]);
    }
    for (const [feed, group] of missingByFeed) {
      let ownerId = userId;
      if (feed) {
        const owner = await users.getByUsername(feed);
        if (!owner?.linksPublic || !hasActiveSubscription(owner)) continue;
        ownerId = owner._id;
      }
      const images = await links.getPreviewImages(ownerId, group.map(link => link.url), Boolean(feed));
      for (const link of group) link.ogImage = images.get(links.normalizeUrl(link.url));
    }
    const meta = await emails.getDigestMeta(digest.emailIds, userId);
    const senderIds = [
      ...new Set(
        [...meta.values()]
          .map((entry) => entry.senderId)
          .filter((senderId): senderId is string => !!senderId),
      ),
    ];
    const fromEmails = [
      ...new Set(
        [...meta.values()]
          .map((entry) => entry.fromEmail)
          .filter((addr): addr is string => !!addr),
      ),
    ];
    const matchedSenders = await senders.findForEmails(userId, senderIds, fromEmails);
    const senderById = new Map(matchedSenders.map((s) => [s._id, s]));
    const senderByEmail = new Map(matchedSenders.map((s) => [s.email, s]));

    const emailGroups = items.emailGroups.map(group => ({
      ...group,
      emails: group.emails.map(email => {
        const entry = meta.get(email.id);
        const sender =
          (entry?.senderId ? senderById.get(entry.senderId) : undefined) ??
          (entry?.fromEmail ? senderByEmail.get(entry.fromEmail) : undefined);
        const source = sender
          ? {
              id: sender._id,
              name: sender.name,
              color: sender.color,
              email: sender.email,
              faviconUrl: sender.faviconUrl,
            }
          : null;
        return {
          ...email,
          read: entry?.read ?? null,
          ...(entry?.fromEmail ? { fromEmail: entry.fromEmail } : {}),
          source,
          ...(entry?.previewImage ? { previewImage: entry.previewImage } : {}),
          ...(entry?.excerpt ? { excerpt: entry.excerpt } : {}),
        };
      }),
    }));
    c.header("Cache-Control", "private, no-store");
    return c.json({ ...summary, ...items, emailGroups });
  }

  const etag = `W/"${digest._id}-${digest.htmlBody?.length ?? 0}"`;
  c.header("ETag", etag);
  c.header(
    "Cache-Control",
    digest.htmlBody ? "private, max-age=3600" : "private, no-cache",
  );

  if (c.req.header("If-None-Match") === etag) {
    return c.body(null, 304);
  }

  return c.json(digest);
});
