import { Hono } from "hono";
import { links, tags, users } from "../db";
import { hydrateItem, hydrateItems, hydrateTags } from "../tags";
import { hasActiveSubscription } from "../billing/subscription";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";

// Public profiles and authenticated follow controls for users who have made their links feed public.
export const publicRoutes = new Hono<{ Variables: { userId: string } }>();

async function getPublicUser(username: string) {
  const user = await users.getByUsername(username);
  return user?.linksPublic && hasActiveSubscription(user) ? user : null;
}

publicRoutes.use("/:username/follow", authMiddleware, subscriptionMiddleware);

publicRoutes.get("/:username/follow", async (c) => {
  const feed = await getPublicUser(c.req.param("username"));
  if (!feed) return c.json({ error: "Feed not found" }, 404);
  const viewer = await users.getById(c.get("userId"));
  return c.json({
    following:
      viewer?.followedFeeds?.some((f) => f.userId === feed._id) ?? false,
  });
});

publicRoutes.put("/:username/follow", async (c) => {
  const feed = await getPublicUser(c.req.param("username"));
  if (!feed) return c.json({ error: "Feed not found" }, 404);
  if (feed._id === c.get("userId"))
    return c.json({ error: "You cannot follow your own feed" }, 400);
  await users.setFeedFollow(c.get("userId"), feed._id, true);
  return c.json({ following: true });
});

publicRoutes.delete("/:username/follow", async (c) => {
  const feed = await users.getByUsername(c.req.param("username"));
  if (feed) await users.setFeedFollow(c.get("userId"), feed._id, false);
  return c.json({ following: false });
});

// GET /public/:username - Public profile for a shared links feed
publicRoutes.get("/:username", async (c) => {
  const user = await getPublicUser(c.req.param("username"));
  if (!user) {
    return c.json({ error: "Feed not found" }, 404);
  }

  const tagIds = await links.distinctTagIds(user._id, { publicOnly: true });
  const used = await hydrateTags(tagIds);

  return c.json({
    username: user.username,
    tags: used.sort((a, b) => a.name.localeCompare(b.name)),
  });
});

// GET /public/:username/links - Paginated public links, `?tag=name` filters
publicRoutes.get("/:username/links", async (c) => {
  const user = await getPublicUser(c.req.param("username"));
  if (!user) {
    return c.json({ error: "Feed not found" }, 404);
  }

  const numItems = Math.min(parseInt(c.req.query("limit") || "") || 25, 100);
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
    ({ userId, hidden, ...link }) => link,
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
  const { userId, hidden, ...visible } = await hydrateItem(link);
  return c.json({ username: user.username, link: visible });
});
