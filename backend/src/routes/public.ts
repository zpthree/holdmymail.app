import { Hono, type Context } from "hono";
import { comments, links, tags, users } from "../db";
import type { FollowedFeed } from "../db/types";
import { hydrateItem, hydrateItems, hydrateTags } from "../tags";
import { hasActiveSubscription } from "../billing/subscription";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import {
  extractFirstName,
  gravatarUrlForEmail,
  parseCommentInput,
  publicAvatarPath,
  serializeComment,
  serializeComments,
  validateParentComment,
} from "../comments";

// Public profiles and authenticated follow controls for users who have made their links feed public.
export const publicRoutes = new Hono<{ Variables: { userId: string } }>();

async function getPublicUser(username: string) {
  const user = await users.getByUsername(username);
  return user?.linksPublic && hasActiveSubscription(user) ? user : null;
}

const MAX_FOLLOWED_FEEDS = 100;
const MAX_FOLLOW_TAGS = 20;

async function readFollowTags(c: Context): Promise<string[]> {
  const queryTags = c.req.queries("tag");
  const normalizedQuery = queryTags?.length
    ? users.normalizeFollowTags(queryTags)
    : [];
  if (normalizedQuery.length > 0) {
    return normalizedQuery.slice(0, MAX_FOLLOW_TAGS);
  }
  if (c.req.method === "PUT" || c.req.method === "DELETE") {
    const body = await c.req.json().catch(() => null);
    if (body && Array.isArray(body.tags)) {
      return users
        .normalizeFollowTags(
          body.tags.filter((t: unknown): t is string => typeof t === "string"),
        )
        .slice(0, MAX_FOLLOW_TAGS);
    }
  }
  return [];
}

function serializeFollowState(
  followedFeeds: FollowedFeed[] | undefined,
  feedId: string,
  requestedTags: string[],
) {
  const entries = (followedFeeds ?? []).filter((f) => f.userId === feedId);
  const viewsByKey = new Map<string, string[]>();
  for (const entry of entries) {
    const normalized = users.normalizeFollowTags(entry.tags);
    viewsByKey.set(normalized.join("\0"), normalized);
  }
  const followedViews = [...viewsByKey.values()].sort((a, b) => {
    if (a.length === 0) return -1;
    if (b.length === 0) return 1;
    return a.join("\0").localeCompare(b.join("\0"));
  });
  return {
    following: entries.some((f) => users.sameFollowTags(f.tags, requestedTags)),
    followingAll: viewsByKey.has(""),
    tags: requestedTags,
    followedViews,
  };
}

publicRoutes.use("/:username/follow", authMiddleware, subscriptionMiddleware);

publicRoutes.get("/:username/follow", async (c) => {
  c.header("Cache-Control", "no-store");
  const feed = await getPublicUser(c.req.param("username"));
  if (!feed) return c.json({ error: "Feed not found" }, 404);
  const requestedTags = await readFollowTags(c);
  const viewer = await users.getById(c.get("userId"));
  return c.json(
    serializeFollowState(viewer?.followedFeeds, feed._id, requestedTags),
  );
});

publicRoutes.put("/:username/follow", async (c) => {
  const feed = await getPublicUser(c.req.param("username"));
  if (!feed) return c.json({ error: "Feed not found" }, 404);
  if (feed._id === c.get("userId"))
    return c.json({ error: "You cannot follow your own feed" }, 400);
  const requestedTags = await readFollowTags(c);
  const existingViewer = await users.getById(c.get("userId"));
  const alreadyFollowing = existingViewer?.followedFeeds?.some(
    (f) => f.userId === feed._id && users.sameFollowTags(f.tags, requestedTags),
  );
  if (
    !alreadyFollowing &&
    (existingViewer?.followedFeeds?.length ?? 0) >= MAX_FOLLOWED_FEEDS
  ) {
    return c.json(
      { error: `You can follow at most ${MAX_FOLLOWED_FEEDS} feed views` },
      400,
    );
  }
  await users.setFeedFollow(c.get("userId"), feed._id, true, requestedTags);
  const viewer = await users.getById(c.get("userId"));
  return c.json(
    serializeFollowState(viewer?.followedFeeds, feed._id, requestedTags),
  );
});

publicRoutes.delete("/:username/follow", async (c) => {
  const requestedTags = await readFollowTags(c);
  const feed = await users.getByUsername(c.req.param("username"));
  if (!feed) {
    return c.json({
      following: false,
      followingAll: false,
      tags: requestedTags,
      followedViews: [],
    });
  }
  await users.setFeedFollow(c.get("userId"), feed._id, false, requestedTags);
  const viewer = await users.getById(c.get("userId"));
  return c.json(
    serializeFollowState(viewer?.followedFeeds, feed._id, requestedTags),
  );
});

const ALLOWED_AVATAR_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_AVATAR_BYTES = 512 * 1024;

// GET /public/:username/avatar - Proxy Gravatar image without exposing login email hashes
publicRoutes.get("/:username/avatar", async (c) => {
  const requestedSize = c.req.query("s");
  const size = requestedSize === "160" ? 160 : 80;

  const user = await users.getByUsername(c.req.param("username"));
  if (!user?.email) {
    c.header("Cache-Control", "public, max-age=300");
    return c.body(null, 404);
  }

  const isPublicOwner = Boolean(user.linksPublic && hasActiveSubscription(user));
  const isVisible = isPublicOwner || (await comments.hasCommentByUser(user._id));
  if (!isVisible) {
    c.header("Cache-Control", "public, max-age=300");
    return c.body(null, 404);
  }

  const upstreamUrl = gravatarUrlForEmail(user.email, size);
  if (!upstreamUrl) {
    c.header("Cache-Control", "public, max-age=300");
    return c.body(null, 404);
  }

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    c.header("Cache-Control", "no-store");
    return c.body(null, 502);
  }

  if (upstream.status === 404) {
    await upstream.body?.cancel();
    c.header("Cache-Control", "public, max-age=300");
    return c.body(null, 404);
  }
  if (!upstream.ok) {
    await upstream.body?.cancel();
    c.header("Cache-Control", "no-store");
    return c.body(null, 502);
  }

  const contentType = upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ALLOWED_AVATAR_CONTENT_TYPES.has(contentType)) {
    await upstream.body?.cancel();
    c.header("Cache-Control", "public, max-age=300");
    return c.body(null, 404);
  }

  const contentLength = Number(upstream.headers.get("content-length") || "0");
  if (contentLength > MAX_AVATAR_BYTES) {
    await upstream.body?.cancel();
    c.header("Cache-Control", "public, max-age=300");
    return c.body(null, 404);
  }

  const bytes = new Uint8Array(await upstream.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_AVATAR_BYTES) {
    c.header("Cache-Control", "public, max-age=300");
    return c.body(null, 404);
  }

  c.header("Content-Type", contentType);
  c.header("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
  c.header("Cross-Origin-Resource-Policy", "cross-origin");
  return c.body(bytes, 200);
});

// GET /public/:username - Public profile for a shared links feed
publicRoutes.get("/:username", async (c) => {
  const user = await getPublicUser(c.req.param("username"));
  if (!user) {
    return c.json({ error: "Feed not found" }, 404);
  }

  const tagIds = await links.distinctTagIds(user._id, { publicOnly: true });
  const used = await hydrateTags(tagIds);
  const avatarUrl = publicAvatarPath(user.username, 160);

  return c.json({
    username: user.username,
    firstName: extractFirstName(user.name) ?? user.username,
    avatarUrl,
    tags: used.sort((a, b) => a.name.localeCompare(b.name)),
  });
});

// GET /public/:username/links - Paginated public links, `?tag=name` filters
publicRoutes.get("/:username/links", async (c) => {
  const user = await getPublicUser(c.req.param("username"));
  if (!user) {
    return c.json({ error: "Feed not found" }, 404);
  }

  const numItems = Math.max(
    1,
    Math.min(parseInt(c.req.query("limit") || "", 10) || 25, 100),
  );
  const cursor = c.req.query("cursor") || null;
  const tagNames = c.req.queries("tag");
  const tagIds = tagNames?.length
    ? await tags.findIdsByNames(user._id, tagNames)
    : undefined;

  const result = await links.paginatedListByUser(user._id, numItems, cursor, {
    tagIds,
    publicOnly: true,
  });

  const items = (await hydrateItems(result.page)).map(
    ({ userId, hidden, favorite, ...link }) => link,
  );

  return c.json({
    items,
    cursor: result.continueCursor,
    hasMore: !result.isDone,
  });
});

publicRoutes.get("/:username/links/:id", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = await getPublicUser(c.req.param("username"));
  const link = user && await links.getPublicById(user._id, c.req.param("id"));
  if (!link) return c.json({ error: "Link not found" }, 404);
  const { userId, hidden, favorite, ...visible } = await hydrateItem(link);
  const avatarUrl = publicAvatarPath(user.username, 80);
  return c.json({
    username: user.username,
    firstName: extractFirstName(user.name) ?? user.username,
    avatarUrl,
    link: visible,
  });
});

// GET /public/:username/links/:id/comments - List comments on a public link
publicRoutes.get("/:username/links/:id/comments", async (c) => {
  c.header("Cache-Control", "no-store");
  const owner = await getPublicUser(c.req.param("username"));
  const link =
    owner &&
    (await links.getPublicById(owner._id, c.req.param("id"), {
      includeScreenshot: false,
    }));
  if (!owner || !link) return c.json({ error: "Link not found" }, 404);

  const items = await comments.listByLink(link._id);
  return c.json({
    comments: await serializeComments(items, owner._id),
  });
});

// POST /public/:username/links/:id/comments - Add a comment or reply on a public link
publicRoutes.post("/:username/links/:id/comments", authMiddleware, async (c) => {
  const owner = await getPublicUser(c.req.param("username"));
  const link =
    owner &&
    (await links.getPublicById(owner._id, c.req.param("id"), {
      includeScreenshot: false,
    }));
  if (!owner || !link) return c.json({ error: "Link not found" }, 404);

  const rawBody = await c.req.json().catch(() => null);
  const parsed = parseCommentInput(rawBody);
  if (!parsed.ok) return c.json({ error: parsed.error }, 400);

  const parentCheck = await validateParentComment(link._id, parsed.parentId);
  if (!parentCheck.ok) return c.json({ error: parentCheck.error }, 404);

  const author = await users.getById(c.get("userId"));
  if (!author) return c.json({ error: "Unauthorized" }, 401);

  const created = await comments.create({
    linkId: link._id,
    userId: author._id,
    username: author.username,
    parentId: parsed.parentId,
    body: parsed.body,
  });

  if (!created) return c.json({ error: "Failed to create comment" }, 500);
  return c.json(serializeComment(created, owner._id, author), 201);
});

// DELETE /public/:username/links/:id/comments/:commentId - Delete a comment (author or link owner)
publicRoutes.delete(
  "/:username/links/:id/comments/:commentId",
  authMiddleware,
  async (c) => {
    const owner = await getPublicUser(c.req.param("username"));
    const link =
      owner &&
      (await links.getPublicById(owner._id, c.req.param("id"), {
        includeScreenshot: false,
      }));
    if (!owner || !link) return c.json({ error: "Link not found" }, 404);

    const existing = await comments.getById(c.req.param("commentId"));
    if (!existing || existing.linkId !== link._id) {
      return c.json({ error: "Comment not found" }, 404);
    }

    const currentUserId = c.get("userId");
    if (existing.userId !== currentUserId && owner._id !== currentUserId) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const deletedIds = await comments.removeWithDescendants(
      link._id,
      existing._id,
    );
    return c.json({ deletedIds });
  },
);
