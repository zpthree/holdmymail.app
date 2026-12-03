import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Hono } from "hono";
import { comments, links, tags, users } from "../db";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import {
  validTagNames,
  resolveTagNames,
  hydrateItem,
  hydrateItems,
  hydrateTags,
} from "../tags";
import {
  parseCommentInput,
  serializeComment,
  serializeComments,
  validateParentComment,
} from "../comments";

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

const MAX_OG_HTML_BYTES = 512 * 1024;
const MAX_OG_REDIRECTS = 3;

function parseHttpUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(normalized.slice(7));
  }
  const version = isIP(normalized);
  if (version === 4) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4) return true;
    const [a, b, c] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && ((b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) return true;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    // Only ordinary global unicast addresses, excluding transition and reserved prefixes.
    return !/^[23][a-f0-9]{3}:/.test(normalized) ||
      /^(?:2001:(?:[0-1]?[a-f0-9]{1,2}|db8):|2001::|2002:|3fff:)/.test(normalized);
  }
  return true;
}

async function publicAddress(url: URL): Promise<string | null> {
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || url.username || url.password || /(?:^|\.)(localhost|local|internal)$/.test(host)) return null;
  if (isIP(host)) return isPrivateOrReservedIp(host) ? null : host;
  const records = await lookup(host, { all: true });
  if (!records.length || records.some(record => isPrivateOrReservedIp(record.address))) return null;
  return records[0].address;
}

async function readLimitedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

function resolveSafeHttpUrl(href: string, base: URL): string | undefined {
  try {
    const resolved = new URL(href, base.origin);
    return resolved.protocol === "http:" || resolved.protocol === "https:"
      ? resolved.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

async function fetchOgMetadata(url: string): Promise<OgMetadata> {
  try {
    const initial = parseHttpUrl(url);
    if (!initial) return {};
    let current: URL = initial;

    let res: Response | null = null;
    for (let hops = 0; hops <= MAX_OG_REDIRECTS; hops++) {
      const address = await publicAddress(current);
      if (!address) return {};
      const endpoint = new URL(current);
      endpoint.hostname = isIP(address) === 6 ? `[${address}]` : address;
      res = await fetch(endpoint, {
        proxy: "",
        keepalive: false,
        tls: { serverName: current.hostname.replace(/^\[|\]$/g, "") },
        headers: {
          Host: current.host,
          "User-Agent":
            "Mozilla/5.0 (compatible; HoldMyLinkBot/1.0; +https://holdmylink.app)",
          Accept: "text/html",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        await res.body?.cancel().catch(() => {});
        if (!location || hops === MAX_OG_REDIRECTS) return {};
        const nextUrl = new URL(location, current);
        if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") return {};
        current = nextUrl;
        continue;
      }
      break;
    }

    if (!res?.ok) {
      await res?.body?.cancel();
      return {};
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml")
    ) {
      await res.body?.cancel().catch(() => {});
      return {};
    }

    const html = await readLimitedText(res, MAX_OG_HTML_BYTES);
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

// POST /link - Create a new link
linkRoutes.on("POST", ["/", "/pinned", "/hidden"], async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ error: "Invalid request body" }, 400);
  }
  const { url, title, description, screenshot, hidden, tags: rawTags = [] } =
    body as Record<string, unknown>;

  const parsedUrl = parseHttpUrl(url);
  if (!parsedUrl) {
    return c.json({ error: "A valid http(s) URL is required" }, 400);
  }
  const safeUrl = (url as string).trim();

  if (c.req.path.endsWith("/pinned") && !screenshot) return c.json({ error: "A pin screenshot is required" }, 400);
  if (screenshot !== undefined && (
    typeof screenshot !== "string" || screenshot.length > 1_000_000 ||
    !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(screenshot)
  )) return c.json({ error: "Invalid or oversized screenshot" }, 400);

  if (hidden !== undefined && typeof hidden !== "boolean")
    return c.json({ error: "hidden must be a boolean" }, 400);

  const hideFromFeed = c.req.path.endsWith("/hidden") ||
    (hidden ?? ((await users.getById(userId))?.newLinksPublic === false));

  if (!validTagNames(rawTags)) return c.json({ error: "Invalid tags" }, 400);
  const metadata = await fetchOgMetadata(safeUrl);
  const tagIds = rawTags.length ? await resolveTagNames(userId, rawTags) : undefined;

  const link = await links.create({
    userId,
    url: safeUrl,
    title: (typeof title === "string" && title) || metadata.ogTitle,
    description:
      (typeof description === "string" && description) || metadata.ogDescription,
    tagIds,
    ...metadata,
    ...(hideFromFeed ? { hidden: true } : {}),
    ...(typeof screenshot === "string" && screenshot ? { screenshot } : {}),
  });

  return c.json(link ? await hydrateItem(link) : null, 201);
});

// GET /link - List all links for the user
// Optional `?tag=name` (repeatable) filters to links with any of those tags.
linkRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const limitParam = c.req.query("limit");
  const tagNames = c.req.queries("tag");
  const tagIds = tagNames?.length
    ? await tags.findIdsByNames(userId, tagNames)
    : undefined;

  if (limitParam) {
    const numItems = Math.max(1, Math.min(parseInt(limitParam, 10) || 25, 100));
    const cursor = c.req.query("cursor") || null;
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
  const filtered = tagIds
    ? allLinks.filter((l) => l.tagIds?.some((id) => tagIds.includes(id)))
    : allLinks;
  return c.json(await hydrateItems(filtered));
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
  const id = c.req.param("id");

  const link = await links.getById(id, { includeScreenshot: false });
  if (!link || link.userId !== userId) {
    return c.json({ error: "Link not found" }, 404);
  }

  const items = await comments.listByLink(link._id);
  return c.json({
    comments: await serializeComments(items, userId),
  });
});

// POST /link/:id/comments - Owner adds a comment or reply on their saved link
linkRoutes.post("/:id/comments", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  const link = await links.getById(id, { includeScreenshot: false });
  if (!link || link.userId !== userId) {
    return c.json({ error: "Link not found" }, 404);
  }

  const rawBody = await c.req.json().catch(() => null);
  const parsed = parseCommentInput(rawBody);
  if (!parsed.ok) return c.json({ error: parsed.error }, 400);

  const parentCheck = await validateParentComment(link._id, parsed.parentId);
  if (!parentCheck.ok) return c.json({ error: parentCheck.error }, 404);

  const author = await users.getById(userId);
  if (!author) return c.json({ error: "Unauthorized" }, 401);

  const created = await comments.create({
    linkId: link._id,
    userId: author._id,
    username: author.username,
    parentId: parsed.parentId,
    body: parsed.body,
  });

  if (!created) return c.json({ error: "Failed to create comment" }, 500);
  return c.json(serializeComment(created, userId, author), 201);
});

// DELETE /link/:id/comments/:commentId - Owner deletes any comment on their saved link
linkRoutes.delete("/:id/comments/:commentId", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  const link = await links.getById(id, { includeScreenshot: false });
  if (!link || link.userId !== userId) {
    return c.json({ error: "Link not found" }, 404);
  }

  const existing = await comments.getById(c.req.param("commentId"));
  if (!existing || existing.linkId !== link._id) {
    return c.json({ error: "Comment not found" }, 404);
  }

  const deletedIds = await comments.removeWithDescendants(
    link._id,
    existing._id,
  );
  return c.json({ deletedIds });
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

  const existing = await links.getById(id, { includeScreenshot: false });
  if (!existing || existing.userId !== userId) {
    return c.json({ error: "Link not found" }, 404);
  }

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ error: "Invalid request body" }, 400);
  }

  if (body.url !== undefined && !parseHttpUrl(body.url)) {
    return c.json({ error: "A valid http(s) URL is required" }, 400);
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
    const link = await links.getById(id, { includeScreenshot: false });

    if (!link || link.userId !== userId) {
      return c.json({ error: "Link not found" }, 404);
    }

    await links.remove(id);
    return c.json({ message: "Link deleted" });
  } catch {
    return c.json({ error: "Link not found" }, 404);
  }
});
