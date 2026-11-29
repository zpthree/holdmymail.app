import { Hono } from "hono";
import { links, tags, users } from "../db";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import {
  resolveTagNames,
  hydrateItem,
  hydrateItems,
  hydrateTags,
} from "../tags";

type Env = {
  Variables: {
    userId: string;
  };
};

export const linkRoutes = new Hono<Env>();

linkRoutes.use("*", authMiddleware);
linkRoutes.use("*", subscriptionMiddleware);

interface OgMetadata {
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogSiteName?: string;
  favicon?: string;
}

async function fetchOgMetadata(url: string): Promise<OgMetadata> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; HoldMyLinkBot/1.0; +https://holdmylink.app)",
        Accept: "text/html",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return {};

    const html = await res.text();
    const meta: OgMetadata = {};

    const decodeEntities = (str: string) =>
      str
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_, n) =>
          String.fromCharCode(parseInt(n, 16)),
        )
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#039;/g, "'");

    // Parse og: meta tags
    const ogMatches = html.matchAll(
      /<meta\s+(?:[^>]*?\s)?(?:property|name)\s*=\s*["'](og:[^"']+)["']\s+(?:[^>]*?\s)?content\s*=\s*["']([^"']*)["'][^>]*>/gi,
    );
    for (const m of ogMatches) {
      const prop = m[1].toLowerCase();
      const content = decodeEntities(m[2]);
      if (prop === "og:title") meta.ogTitle = content;
      else if (prop === "og:description") meta.ogDescription = content;
      else if (prop === "og:image") meta.ogImage = content;
      else if (prop === "og:site_name") meta.ogSiteName = content;
    }

    // Also check content-first attribute order
    const ogMatchesReverse = html.matchAll(
      /<meta\s+(?:[^>]*?\s)?content\s*=\s*["']([^"']*)["']\s+(?:[^>]*?\s)?(?:property|name)\s*=\s*["'](og:[^"']+)["'][^>]*>/gi,
    );
    for (const m of ogMatchesReverse) {
      const content = decodeEntities(m[1]);
      const prop = m[2].toLowerCase();
      if (prop === "og:title" && !meta.ogTitle) meta.ogTitle = content;
      else if (prop === "og:description" && !meta.ogDescription)
        meta.ogDescription = content;
      else if (prop === "og:image" && !meta.ogImage) meta.ogImage = content;
      else if (prop === "og:site_name" && !meta.ogSiteName)
        meta.ogSiteName = content;
    }

    // Fallback: meta description
    if (!meta.ogDescription) {
      const descMatch = html.match(
        /<meta\s+(?:[^>]*?\s)?name\s*=\s*["']description["']\s+(?:[^>]*?\s)?content\s*=\s*["']([^"']*)["'][^>]*>/i,
      );
      if (descMatch) meta.ogDescription = decodeEntities(descMatch[1]);
    }

    // Favicon
    const iconMatch = html.match(
      /<link\s+[^>]*?rel\s*=\s*["'](?:icon|shortcut icon)["'][^>]*?href\s*=\s*["']([^"']+)["'][^>]*>/i,
    );
    if (iconMatch) {
      const href = iconMatch[1];
      if (href.startsWith("http")) {
        meta.favicon = href;
      } else {
        const base = new URL(url);
        meta.favicon = new URL(href, base.origin).toString();
      }
    } else {
      // Default favicon path
      const base = new URL(url);
      meta.favicon = `${base.origin}/favicon.ico`;
    }

    // Make relative og:image absolute
    if (meta.ogImage && !meta.ogImage.startsWith("http")) {
      const base = new URL(url);
      meta.ogImage = new URL(meta.ogImage, base.origin).toString();
    }

    return meta;
  } catch {
    return {};
  }
}

// POST /link - Create a new link
linkRoutes.on("POST", ["/", "/pinned", "/hidden"], async (c) => {
  const userId = c.get("userId");
  const { url, title, description, screenshot, hidden, tags = [] } = await c.req.json();

  if (!url) {
    return c.json({ error: "URL is required" }, 400);
  }

  if (c.req.path.endsWith("/pinned") && !screenshot) return c.json({ error: "A pin screenshot is required" }, 400);
  if (screenshot !== undefined && (
    typeof screenshot !== "string" || screenshot.length > 1_000_000 ||
    !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(screenshot)
  )) return c.json({ error: "Invalid or oversized screenshot" }, 400);

  if (hidden !== undefined && typeof hidden !== "boolean")
    return c.json({ error: "hidden must be a boolean" }, 400);

  const hideFromFeed = c.req.path.endsWith("/hidden") ||
    (hidden ?? ((await users.getById(userId))?.newLinksPublic === false));

  // Fetch OG metadata from the URL
  const metadata = await fetchOgMetadata(url);

  // Resolve tag names to IDs
  const tagIds =
    tags.length > 0 ? await resolveTagNames(userId, tags) : undefined;

  const link = await links.create({
    userId,
    url,
    title: title || metadata.ogTitle,
    description: description || metadata.ogDescription,
    tagIds,
    ...metadata,
    ...(hideFromFeed ? { hidden: true } : {}),
    ...(screenshot ? { screenshot } : {}),
  });

  return c.json(link ? await hydrateItem(link) : null, 201);
});

// GET /link - List all links for the user
// Optional `?tag=name` (repeatable) filters to links with any of those tags.
linkRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const limitParam = c.req.query("limit");

  if (limitParam) {
    const numItems = Math.min(parseInt(limitParam) || 25, 100);
    const cursor = c.req.query("cursor") || null;
    const tagNames = c.req.queries("tag");
    const tagIds = tagNames?.length
      ? await tags.findIdsByNames(userId, tagNames)
      : undefined;
    const result = await links.paginatedListByUser(userId, numItems, cursor, {
      tagIds,
    });
    return c.json({
      items: await hydrateItems(result.page),
      cursor: result.continueCursor,
      hasMore: !result.isDone,
    });
  }

  const allLinks = await links.listByUser(userId);
  return c.json(await hydrateItems(allLinks));
});

// GET /link/tags - Tags used across the user's links
linkRoutes.get("/tags", async (c) => {
  const userId = c.get("userId");
  const tagIds = await links.distinctTagIds(userId);
  const used = await hydrateTags(tagIds);
  return c.json(used.sort((a, b) => a.name.localeCompare(b.name)));
});

// GET /link/check?url=... - Check whether a URL is already saved for the user
linkRoutes.get("/check", async (c) => {
  const userId = c.get("userId");
  const url = c.req.query("url")?.trim();

  if (!url) {
    return c.json({ error: "url query parameter is required" }, 400);
  }

  const link = await links.findByUserAndUrl(userId, url);
  return c.json({
    saved: Boolean(link),
    link: link ? await hydrateItem(link) : null,
  });
});

// GET /link/urls - Lightweight list of all saved link URLs for the user
linkRoutes.get("/urls", async (c) => {
  const userId = c.get("userId");
  const urls = await links.listUrlsByUser(userId);
  return c.json({ urls });
});

// PATCH /link/bulk/visibility - Hide or show links on the public feed
linkRoutes.patch("/bulk/visibility", async (c) => {
  const userId = c.get("userId");
  const { ids, hidden } = await c.req.json();

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return c.json({ error: "ids array is required" }, 400);
  }
  if (typeof hidden !== "boolean") {
    return c.json({ error: "hidden must be a boolean" }, 400);
  }

  const updated = await links.setHidden(userId, ids, hidden);
  return c.json({ updated });
});

// GET /link/:id - Get a specific link
linkRoutes.get("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  try {
    const link = await links.getById(id);

    if (!link || link.userId !== userId) {
      return c.json({ error: "Link not found" }, 404);
    }

    return c.json(await hydrateItem(link));
  } catch {
    return c.json({ error: "Link not found" }, 404);
  }
});

// PUT /link/:id - Update a link
linkRoutes.put("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  try {
    const existing = await links.getById(id);

    if (!existing || existing.userId !== userId) {
      return c.json({ error: "Link not found" }, 404);
    }

    const body = await c.req.json();

    // Resolve tag names to IDs if provided
    const tagIds = body.tags
      ? await resolveTagNames(userId, body.tags)
      : undefined;

    const link = await links.update(id, {
      url: body.url,
      title: body.title,
      description: body.description,
      tagIds,
      hidden: typeof body.hidden === "boolean" ? body.hidden : undefined,
    });

    return c.json(link ? await hydrateItem(link) : null);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Link not found";
    return c.json({ error: message }, 404);
  }
});

// DELETE /link/bulk - Bulk delete links
linkRoutes.delete("/bulk", async (c) => {
  const userId = c.get("userId");
  const { ids } = await c.req.json();

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return c.json({ error: "ids array is required" }, 400);
  }

  let deleted = 0;
  for (const id of ids) {
    try {
      const link = await links.getById(id);
      if (link && link.userId === userId) {
        await links.remove(id);
        deleted++;
      }
    } catch {
      // skip invalid ids
    }
  }

  return c.json({ deleted });
});

// DELETE /link/:id - Delete a link
linkRoutes.delete("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  try {
    const link = await links.getById(id);

    if (!link || link.userId !== userId) {
      return c.json({ error: "Link not found" }, 404);
    }

    await links.remove(id);
    return c.json({ message: "Link deleted" });
  } catch {
    return c.json({ error: "Link not found" }, 404);
  }
});
