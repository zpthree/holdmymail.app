import { readDigestItems } from "../emails/digestItems";
import { Hono } from "hono";
import { hasActiveSubscription } from "../billing/subscription";
import { digests, emails, links, users } from "../db";
import {
  resolveSendersForEmails,
  serializeEmailSource,
} from "../emails/hydrate";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import { formatPageResponse, parsePagination } from "./http";

export const digestRoutes = new Hono<AuthEnv>();

digestRoutes.use("*", authMiddleware);
digestRoutes.use("*", subscriptionMiddleware);

digestRoutes.get("/", async (c) => {
  const userId = c.get("userId");

  if (c.req.query("limit")) {
    const { limit, cursor } = parsePagination(c);
    const result = await digests.paginatedListByUser(userId, limit, cursor);
    return c.json(formatPageResponse(result));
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
    // Attach saved screenshots (which take precedence over OG/featured images)
    // and backfill OG images for older archives stored without them.
    const linksByFeed = new Map<string, typeof items.links>();
    for (const link of items.links) {
      const feed = link.followed ? link.source.replace(/^Shared by /, "") : "";
      const group = linksByFeed.get(feed);
      if (group) group.push(link);
      else linksByFeed.set(feed, [link]);
    }
    for (const [feed, group] of linksByFeed) {
      let ownerId = userId;
      if (feed) {
        const owner = await users.getByUsername(feed);
        if (!owner?.linksPublic || !hasActiveSubscription(owner)) continue;
        ownerId = owner._id;
      }
      const images = await links.getPreviewImages(ownerId, group.map(link => link.url), Boolean(feed));
      for (const link of group) {
        const preview = images.get(links.normalizeUrl(link.url));
        if (preview?.screenshot) link.screenshot = preview.screenshot;
        if (!link.ogImage && preview?.ogImage) link.ogImage = preview.ogImage;
      }
    }
    const meta = await emails.getDigestMeta(digest.emailIds, userId);
    const { resolve: resolveSender } = await resolveSendersForEmails(userId, [
      ...meta.values(),
    ]);

    const emailGroups = items.emailGroups.map(group => ({
      ...group,
      emails: group.emails.map(email => {
        const entry = meta.get(email.id);
        const sender = entry ? resolveSender(entry) : undefined;
        return {
          ...email,
          read: entry?.read ?? null,
          ...(entry?.fromEmail ? { fromEmail: entry.fromEmail } : {}),
          source: serializeEmailSource(sender),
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
