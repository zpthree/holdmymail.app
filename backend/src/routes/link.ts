import {
  fetchPublicUrl,
  isHtmlContentType,
  parseHttpUrl,
  readResponseText,
} from "../fetchPublicUrl";
import { Hono } from "hono";
import { links, tags } from "../db";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import {
  validTagNames,
  resolveTagNames,
  hydrateItem,
  hydrateItems,
  hydrateSortedTags,
} from "../tags";
import {
  handleCreateLinkComment,
  handleDeleteLinkComment,
  handleListLinkComments,
} from "../comments";
import { formatPageResponse, parsePagination } from "./http";

export const linkRoutes = new Hono<AuthEnv>();

async function getOwnedLink(
  id: string,
  userId: string,
  options?: { includeScreenshot?: boolean },
) {
  const link = await links.getById(id, options);
  return link && link.userId === userId ? link : null;
}

linkRoutes.get("/shared/:id/:key", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const link = await links.getPrivateShare(c.req.param("id"), c.req.param("key"));
  if (!link) return c.json({ error: "Link not found" }, 404);
  return c.json(link);
});

linkRoutes.use("*", authMiddleware);
linkRoutes.use("*", subscriptionMiddleware);

interface OgMetadata {
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogSiteName?: string;
  favicon?: string;
}

const MAX_OG_HTML_BYTES = 512 * 1024;

function resolveSafeHttpUrl(href: string, base: URL): string | undefined {
  try {
    return parseHttpUrl(new URL(href, base.origin).toString())?.toString();
  } catch {
    return undefined;
  }
}

async function fetchOgMetadata(url: string): Promise<OgMetadata> {
  try {
    const initial = parseHttpUrl(url);
    if (!initial) return {};
    const result = await fetchPublicUrl(initial, "text/html",
      "Mozilla/5.0 (compatible; HoldMyLinkBot/1.0; +https://holdmylink.app)");
    if (!result) return {};
    const { res, url: current } = result;
    if (!res?.ok || !isHtmlContentType(res)) {
      await res?.body?.cancel().catch(() => {});
      return {};
    }

    const html = await readResponseText(res, MAX_OG_HTML_BYTES);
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
      meta.favicon = resolveSafeHttpUrl(iconMatch[1], current);
    } else {
      meta.favicon = `${current.origin}/favicon.ico`;
    }

    // Validate and make relative og:image absolute (http/https only)
    if (meta.ogImage) {
      meta.ogImage = resolveSafeHttpUrl(meta.ogImage, current);
    }

    return meta;
  } catch {
    return {};
  }
}

export async function createLinkForUser(
  userId: string,
  input: {
    url: string;
    title?: string;
    description?: string;
    tags?: string[];
    hidden?: boolean;
    affiliate?: boolean;
    screenshot?: string;
    ogImage?: string;
  },
) {
  const safeUrl = input.url.trim();
  const metadata = await fetchOgMetadata(safeUrl);
  const tagIds = input.tags?.length ? await resolveTagNames(userId, input.tags) : undefined;

  const link = await links.create({
    userId,
    url: safeUrl,
    title: (input.title && input.title.trim()) || metadata.ogTitle,
    description:
      (input.description && input.description.trim()) || metadata.ogDescription,
    tagIds,
    ...metadata,
    ...(input.ogImage ? { ogImage: input.ogImage } : {}),
    ...(input.hidden ? { hidden: true } : {}),
    ...(input.affiliate ? { affiliate: true } : {}),
    ...(input.screenshot ? { screenshot: input.screenshot } : {}),
  });

  return link ? await hydrateItem(link) : null;
}

// POST /link - Create a new link
linkRoutes.on("POST", ["/", "/pinned", "/hidden"], async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ error: "Invalid request body" }, 400);
  }
  const { url, title, description, screenshot, ogImage, hidden, affiliate, tags: rawTags = [] } =
    body as Record<string, unknown>;

  const parsedUrl = parseHttpUrl(url);
  if (!parsedUrl) {
    return c.json({ error: "A valid http(s) URL is required" }, 400);
  }

  if (c.req.path.endsWith("/pinned") && !screenshot) return c.json({ error: "A pin screenshot is required" }, 400);
  if (screenshot !== undefined && (
    typeof screenshot !== "string" || screenshot.length > 1_000_000 ||
    !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(screenshot)
  )) return c.json({ error: "Invalid or oversized screenshot" }, 400);

  let validatedOgImage: string | undefined;
  if (ogImage !== undefined) {
    if (typeof ogImage !== "string" || ogImage.length > 2048) {
      return c.json({ error: "ogImage must be a valid http(s) URL" }, 400);
    }
    const trimmedOgImage = ogImage.trim();
    if (trimmedOgImage) {
      const parsedOgImage = parseHttpUrl(trimmedOgImage, { rejectCredentials: true });
      if (!parsedOgImage) {
        return c.json({ error: "ogImage must be a valid http(s) URL" }, 400);
      }
      validatedOgImage = parsedOgImage.toString();
      if (validatedOgImage.length > 2048) {
        return c.json({ error: "ogImage must be a valid http(s) URL" }, 400);
      }
    }
  }

  if (hidden !== undefined && typeof hidden !== "boolean")
    return c.json({ error: "hidden must be a boolean" }, 400);

  if (affiliate !== undefined && typeof affiliate !== "boolean")
    return c.json({ error: "affiliate must be a boolean" }, 400);

  const hideFromFeed = c.req.path.endsWith("/hidden") ||
    (hidden ?? (c.get("user").newLinksPublic === false));

  if (!validTagNames(rawTags)) return c.json({ error: "Invalid tags" }, 400);

  const saved = await createLinkForUser(userId, {
    url: url as string,
    title: typeof title === "string" ? title : undefined,
    description: typeof description === "string" ? description : undefined,
    tags: rawTags,
    hidden: hideFromFeed,
    affiliate: affiliate === true,
    screenshot: typeof screenshot === "string" && screenshot ? screenshot : undefined,
    ogImage: validatedOgImage,
  });

  return c.json(saved, 201);
});

// GET /link - List all links for the user
// Optional `?tag=name` (repeatable) filters to links with any of those tags.
linkRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const tagNames = c.req.queries("tag");
  const tagIds = tagNames?.length
    ? await tags.findIdsByNames(userId, tagNames)
    : undefined;

  if (c.req.query("limit")) {
    const { limit, cursor } = parsePagination(c);
    const result = await links.paginatedListByUser(userId, limit, cursor, {
      tagIds,
    });
    return c.json(formatPageResponse(result, await hydrateItems(result.page)));
  }

  const allLinks = await links.listByUser(userId);
  const filtered = tagIds
    ? allLinks.filter((l) => l.tagIds?.some((id) => tagIds.includes(id)))
    : allLinks;
  return c.json(await hydrateItems(filtered));
});

// GET /link/tags - Tags used across the user's links
linkRoutes.get("/tags", async (c) => {
  const userId = c.get("userId");
  const tagIds = await links.distinctTagIds(userId);
  return c.json(await hydrateSortedTags(tagIds));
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
  const { ids, hidden } = (await c.req.json().catch(() => null)) ?? {};

  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(id => typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id))) {
    return c.json({ error: "ids array is required" }, 400);
  }
  if (typeof hidden !== "boolean") {
    return c.json({ error: "hidden must be a boolean" }, 400);
  }

  const updated = await links.setHidden(userId, ids, hidden);
  return c.json({ updated });
});

// GET /link/:id/comments - List comments on the owner's saved link
linkRoutes.get("/:id/comments", async (c) => {
  const userId = c.get("userId");
  const link = await getOwnedLink(c.req.param("id"), userId, { includeScreenshot: false });
  if (!link) return c.json({ error: "Link not found" }, 404);
  return handleListLinkComments(c, link._id, userId);
});

// POST /link/:id/comments - Owner adds a comment or reply on their saved link
linkRoutes.post("/:id/comments", async (c) => {
  const userId = c.get("userId");
  const link = await getOwnedLink(c.req.param("id"), userId, { includeScreenshot: false });
  if (!link) return c.json({ error: "Link not found" }, 404);
  return handleCreateLinkComment(c, link._id, userId);
});

// DELETE /link/:id/comments/:commentId - Owner deletes any comment on their saved link
linkRoutes.delete("/:id/comments/:commentId", async (c) => {
  const userId = c.get("userId");
  const link = await getOwnedLink(c.req.param("id"), userId, { includeScreenshot: false });
  if (!link) return c.json({ error: "Link not found" }, 404);
  return handleDeleteLinkComment(c, link._id, userId);
});

linkRoutes.post("/:id/share", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const key = await links.createPrivateShare(c.get("userId"), c.req.param("id"));
  if (!key) return c.json({ error: "Link not found" }, 404);
  return c.json({ key });
});

// GET /link/:id - Get a specific link
linkRoutes.get("/:id", async (c) => {
  try {
    const link = await getOwnedLink(c.req.param("id"), c.get("userId"));
    if (!link) return c.json({ error: "Link not found" }, 404);
    return c.json(await hydrateItem(link));
  } catch {
    return c.json({ error: "Link not found" }, 404);
  }
});

// PUT /link/:id - Update a link
linkRoutes.put("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  const existing = await getOwnedLink(id, userId, { includeScreenshot: false });
  if (!existing) {
    return c.json({ error: "Link not found" }, 404);
  }

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ error: "Invalid request body" }, 400);
  }

  if (body.url !== undefined && !parseHttpUrl(body.url)) {
    return c.json({ error: "A valid http(s) URL is required" }, 400);
  }

  if (body.favorite !== undefined && typeof body.favorite !== "boolean") {
    return c.json({ error: "favorite must be a boolean" }, 400);
  }

  if (body.affiliate !== undefined && typeof body.affiliate !== "boolean") {
    return c.json({ error: "affiliate must be a boolean" }, 400);
  }

  // Resolve tag names to IDs if provided
  if (body.tags !== undefined && !validTagNames(body.tags)) return c.json({ error: "Invalid tags" }, 400);
  const tagIds = body.tags ? await resolveTagNames(userId, body.tags) : undefined;

  const link = await links.update(id, {
    url: typeof body.url === "string" ? body.url.trim() : undefined,
    title: typeof body.title === "string" ? body.title : undefined,
    description:
      typeof body.description === "string" ? body.description : undefined,
    tagIds,
    favorite: body.favorite,
    affiliate: body.affiliate,
    hidden: typeof body.hidden === "boolean" ? body.hidden : undefined,
  });

  return c.json(link ? await hydrateItem(link) : null);
});

// DELETE /link/bulk - Bulk delete links
linkRoutes.delete("/bulk", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  const ids = body?.ids;

  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200) {
    return c.json({ error: "ids array is required" }, 400);
  }

  let deleted = 0;
  for (const id of ids) {
    if (typeof id !== "string") continue;
    try {
      const link = await links.getById(id, { includeScreenshot: false });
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
    const link = await getOwnedLink(id, userId, { includeScreenshot: false });
    if (!link) return c.json({ error: "Link not found" }, 404);

    await links.remove(id);
    return c.json({ message: "Link deleted" });
  } catch {
    return c.json({ error: "Link not found" }, 404);
  }
});
