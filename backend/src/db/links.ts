import type { Document, Filter, ObjectId, WithId } from "mongodb";
import { col, serialize, serializeMany, stripUndefined, toId, toIds } from "./mongo";
import type { LinkCommentDoc, LinkDoc } from "./types";

export const LINK_LIST_PROJECTION = { screenshot: 0, privateShareKey: 0 } as const;
const HTTP_URL_RE = /^https?:\/\//i;
const JPEG_SCREENSHOT_RE = /^data:image\/jpeg;base64,/;
const links = () => col<LinkDoc>("links");

export async function attachFallbackScreenshots<
  T extends { _id: string; ogImage?: string; screenshot?: string },
>(items: T[]): Promise<T[]> {
  const missingIds = items
    .filter((item) => !item.ogImage || !HTTP_URL_RE.test(item.ogImage.trim()))
    .map((item) => toId(item._id))
    .filter((id): id is ObjectId => id !== null);
  if (missingIds.length === 0) return items;

  const docs = await links()
    .find(
      {
        _id: { $in: missingIds },
        screenshot: { $regex: JPEG_SCREENSHOT_RE },
      },
      { projection: { screenshot: 1 } },
    )
    .toArray();
  if (docs.length === 0) return items;

  const screenshots = new Map(
    docs
      .filter(
        (doc): doc is WithId<LinkDoc> & { screenshot: string } =>
          typeof doc.screenshot === "string" && JPEG_SCREENSHOT_RE.test(doc.screenshot),
      )
      .map((doc) => [doc._id.toHexString(), doc.screenshot]),
  );
  if (screenshots.size === 0) return items;

  return items.map((item) => {
    const screenshot = screenshots.get(item._id);
    return screenshot ? { ...item, screenshot } : item;
  });
}

export function linkDate(link: Pick<LinkDoc, "publishedAt" | "_creationTime">): number {
  return link.publishedAt ?? link._creationTime;
}

export function resolvePublishedAt(
  existing: Pick<LinkDoc, "hidden" | "publishedAt" | "_creationTime">,
  nextHidden: boolean,
  now = Date.now(),
): number | undefined {
  if (existing.publishedAt !== undefined) return existing.publishedAt;
  if (!existing.hidden) return existing._creationTime;
  return nextHidden ? undefined : now;
}

function compareLinksByDateDesc(
  a: { _id: string; publishedAt?: number; _creationTime: number },
  b: { _id: string; publishedAt?: number; _creationTime: number },
): number {
  const diff = linkDate(b) - linkDate(a);
  if (diff !== 0) return diff;
  return b._id.localeCompare(a._id);
}

function parseLinkCursor(cursor: string | null): { time?: number; id: ObjectId } | null {
  if (!cursor) return null;
  const sep = cursor.indexOf("_");
  if (sep > 0) {
    const time = Number(cursor.slice(0, sep));
    const id = toId(cursor.slice(sep + 1));
    if (Number.isFinite(time) && id) return { time, id };
  }
  const id = toId(cursor);
  return id ? { id } : null;
}

function isHashRoute(hash: string): boolean {
  return hash.startsWith("#/") || hash.startsWith("#!");
}

function stripPinHash(hash: string): string {
  const idx = hash.lastIndexOf("|hml-pin=");
  if (idx < 0) return hash;
  const cleaned = hash.slice(0, idx);
  return cleaned === "#" ? "" : cleaned;
}

/**
 * Canonicalize a URL for comparison:
 * - Lowercases protocol and hostname, drops default ports (handled by URL)
 * - Strips pin markers and non-route hash fragments (keeps `#/...` and `#!...`)
 * - Removes trailing slashes on non-root paths
 */
export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const u = new URL(trimmed);
    const cleanedHash = stripPinHash(u.hash);
    if (cleanedHash && isHashRoute(cleanedHash)) {
      u.hash = cleanedHash;
    } else {
      u.hash = "";
    }
    if (u.pathname.length > 1) {
      u.pathname = u.pathname.replace(/\/+$/, "") || "/";
    }
    return u.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Build exact URL string candidates for MongoDB lookup so previously stored
 * URLs match across trailing-slash and non-route hash differences.
 */
export function getUrlMatchCandidates(rawUrl: string): string[] {
  const trimmed = rawUrl.trim();
  if (!trimmed) return [];

  const candidates = new Set<string>([trimmed]);

  try {
    const parsed = new URL(trimmed);
    const variants: URL[] = [parsed];

    const cleanedHash = stripPinHash(parsed.hash);
    if (cleanedHash !== parsed.hash) {
      const noPin = new URL(parsed.toString());
      noPin.hash = cleanedHash;
      variants.push(noPin);
    }

    if (cleanedHash && !isHashRoute(cleanedHash)) {
      const noHash = new URL(parsed.toString());
      noHash.hash = "";
      variants.push(noHash);
    }

    for (const v of variants) {
      candidates.add(v.toString());

      if (v.origin === "null") continue;

      if (v.pathname === "/") {
        // Handle root URLs stored without a trailing slash (e.g. "https://example.com")
        candidates.add(`${v.origin}${v.search}${v.hash}`);
      } else {
        const strippedPath = v.pathname.replace(/\/+$/, "") || "/";
        candidates.add(`${v.origin}${strippedPath}${v.search}${v.hash}`);
        if (strippedPath !== "/") {
          candidates.add(`${v.origin}${strippedPath}/${v.search}${v.hash}`);
        } else {
          candidates.add(`${v.origin}${v.search}${v.hash}`);
        }
      }
    }
  } catch {
    // Non-parseable URL — fall back to trimmed string only
  }

  return [...candidates];
}

export async function findByUserAndUrl(userId: string, url: string) {
  const candidates = getUrlMatchCandidates(url);
  if (candidates.length === 0) return null;

  const doc = await links()
    .find({ userId, url: { $in: candidates } }, { projection: LINK_LIST_PROJECTION })
    .sort({ _id: -1 })
    .limit(1)
    .next();
  return serialize(doc);
}

export async function getPreviewImages(userId: string, urls: string[], publicOnly: boolean) {
  const docs = await links().find({
    userId,
    url: { $in: [...new Set(urls.flatMap(getUrlMatchCandidates))] },
    $or: [
      { ogImage: { $regex: HTTP_URL_RE } },
      { screenshot: { $regex: JPEG_SCREENSHOT_RE } },
    ],
    ...buildFilter({ publicOnly }),
  }, { projection: { url: 1, ogImage: 1, screenshot: 1 } }).toArray();

  const map = new Map<string, { ogImage?: string; screenshot?: string }>();
  for (const doc of docs) {
    const key = normalizeUrl(doc.url);
    const ogImage = doc.ogImage && HTTP_URL_RE.test(doc.ogImage) ? doc.ogImage : undefined;
    const screenshot =
      !ogImage && typeof doc.screenshot === "string" && JPEG_SCREENSHOT_RE.test(doc.screenshot)
        ? doc.screenshot
        : undefined;
    if (!ogImage && !screenshot) continue;
    const existing = map.get(key);
    if (!existing || (!existing.ogImage && ogImage)) {
      map.set(key, ogImage ? { ogImage } : { screenshot });
    }
  }
  return map;
}

export async function listUrlsByUser(userId: string): Promise<string[]> {
  const docs = await links()
    .find({ userId }, { projection: { url: 1, _id: 0 } })
    .sort({ _id: -1 })
    .toArray();
  return docs
    .map((doc) => doc.url)
    .filter((u): u is string => typeof u === "string" && u.length > 0);
}

export async function listByUserSince(
  userId: string,
  since: number,
  through: number,
  filter: LinkListFilter & { byCreationTime?: boolean } = {},
) {
  const { byCreationTime, ...listFilter } = filter;
  const timeFilter = byCreationTime
    ? { _creationTime: { $gt: since, $lte: through } }
    : {
        $or: [
          { publishedAt: { $gt: since, $lte: through } },
          { publishedAt: { $exists: false }, _creationTime: { $gt: since, $lte: through } },
        ],
      };

  const docs = await links()
    .find(
      {
        userId,
        ...buildFilter(listFilter),
        ...timeFilter,
      },
      { projection: LINK_LIST_PROJECTION },
    )
    .sort({ _id: -1 })
    .toArray();
  return serializeMany(docs).sort(compareLinksByDateDesc);
}

export async function create(args: Omit<LinkDoc, "_creationTime">) {
  const now = Date.now();
  const result = await links().insertOne({
    ...args,
    _creationTime: now,
    ...(args.hidden ? {} : { publishedAt: args.publishedAt ?? now }),
  });
  return serialize(await links().findOne({ _id: result.insertedId }, { projection: LINK_LIST_PROJECTION }));
}

export async function listByUser(userId: string) {
  const docs = await links().find({ userId }, { projection: LINK_LIST_PROJECTION }).sort({ _id: -1 }).toArray();
  return attachFallbackScreenshots(serializeMany(docs).sort(compareLinksByDateDesc));
}

export interface LinkListFilter {
  /** Only include links tagged with at least one of these tag IDs */
  tagIds?: string[];
  /** Exclude links hidden from the public feed */
  publicOnly?: boolean;
}

function buildFilter({ tagIds, publicOnly }: LinkListFilter = {}) {
  const filter: Record<string, unknown> = {};
  if (tagIds) filter.tagIds = { $in: tagIds };
  if (publicOnly) filter.hidden = { $ne: true };
  return filter;
}

export async function paginatedListByUser(
  userId: string,
  numItems: number,
  cursor: string | null,
  listFilter: LinkListFilter = {},
) {
  const safeLimit = Math.max(1, Math.min(Math.floor(numItems) || 25, 100));
  const matchFilter: Record<string, unknown> = {
    ...buildFilter(listFilter),
    userId,
  };
  const parsedCursor = parseLinkCursor(cursor);

  const pipeline: Record<string, unknown>[] = [
    { $match: matchFilter },
    { $project: LINK_LIST_PROJECTION },
    {
      $addFields: {
        _sortTime: {
          $ifNull: [
            "$publishedAt",
            { $ifNull: ["$_creationTime", { $toLong: { $toDate: "$_id" } }] },
          ],
        },
      },
    },
  ];

  if (parsedCursor) {
    if (parsedCursor.time !== undefined) {
      pipeline.push({
        $match: {
          $or: [
            { _sortTime: { $lt: parsedCursor.time } },
            { _sortTime: parsedCursor.time, _id: { $lt: parsedCursor.id } },
          ],
        },
      });
    } else {
      pipeline.push({ $match: { _id: { $lt: parsedCursor.id } } });
    }
  }

  pipeline.push(
    { $sort: { _sortTime: -1, _id: -1 } },
    { $limit: safeLimit + 1 },
    { $project: { _sortTime: 0 } },
  );

  const docs = await links().aggregate<WithId<LinkDoc>>(pipeline).toArray();
  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const page = await attachFallbackScreenshots(serializeMany(pageDocs));
  const last = page.length ? page[page.length - 1] : null;
  const continueCursor = last ? `${linkDate(last)}_${last._id}` : "";

  return { page, continueCursor, isDone: !hasMore };
}

/** Distinct tag IDs used across a user's links */
export async function distinctTagIds(
  userId: string,
  listFilter: LinkListFilter = {},
): Promise<string[]> {
  const ids = await links().distinct("tagIds", {
    ...buildFilter(listFilter),
    userId,
  });
  return ids.filter((id): id is string => typeof id === "string");
}

export async function setHidden(userId: string, ids: string[], hidden: boolean) {
  const oids = toIds(ids);
  if (oids.length === 0) return 0;
  const now = Date.now();
  const result = await links().updateMany(
    { _id: { $in: oids }, userId },
    [
      {
        $set: {
          publishedAt: {
            $ifNull: [
              "$publishedAt",
              {
                $cond: [
                  { $eq: ["$hidden", true] },
                  hidden ? "$$REMOVE" : now,
                  "$_creationTime",
                ],
              },
            ],
          },
          hidden,
        },
      },
    ],
  );
  return result.matchedCount;
}

export async function createPrivateShare(userId: string, id: string) {
  const _id = toId(id);
  if (!_id) return null;
  const doc = await links().findOneAndUpdate(
    { _id, userId },
    [{ $set: { privateShareKey: { $ifNull: ["$privateShareKey", crypto.randomUUID()] } } }],
    { returnDocument: "after", projection: { privateShareKey: 1 } },
  );
  return doc?.privateShareKey ?? null;
}

export async function getPrivateShare(id: string, key: string) {
  const _id = toId(id);
  if (!_id) return null;
  return serialize(await links().findOne(
    { _id, privateShareKey: key },
    { projection: { url: 1, title: 1, ogTitle: 1, description: 1, ogDescription: 1, ogImage: 1, favicon: 1, screenshot: 1 } },
  ));
}

async function findOneLink(
  filter: Filter<LinkDoc>,
  includeScreenshot: boolean,
  whenIncludingScreenshot?: Document,
) {
  const projection = includeScreenshot ? whenIncludingScreenshot : LINK_LIST_PROJECTION;
  return serialize(
    await links().findOne<WithId<LinkDoc>>(
      filter,
      projection ? { projection } : undefined,
    ),
  );
}

export async function getPublicById(
  userId: string,
  id: string,
  { includeScreenshot = true }: { includeScreenshot?: boolean } = {},
) {
  const oid = toId(id);
  if (!oid) return null;
  return findOneLink(
    { _id: oid, userId, hidden: { $ne: true } },
    includeScreenshot,
    { privateShareKey: 0 },
  );
}

export async function getById(
  id: string,
  { includeScreenshot = true }: { includeScreenshot?: boolean } = {},
) {
  const oid = toId(id);
  if (!oid) return null;
  return findOneLink({ _id: oid }, includeScreenshot);
}

export async function update(
  id: string,
  updates: Partial<
    Pick<
      LinkDoc,
      | "url"
      | "title"
      | "description"
      | "tagIds"
      | "ogTitle"
      | "ogDescription"
      | "ogImage"
      | "ogSiteName"
      | "favicon"
      | "hidden"
      | "favorite"
    >
  >,
) {
  const oid = toId(id);
  if (!oid) return null;
  const filtered: Record<string, unknown> = stripUndefined(updates);
  if (typeof updates.hidden === "boolean") {
    const existing = await links().findOne(
      { _id: oid },
      { projection: { hidden: 1, publishedAt: 1, _creationTime: 1 } },
    );
    if (!existing) return null;
    const creationTime = existing._creationTime ?? oid.getTimestamp().getTime();
    const publishedAt = resolvePublishedAt(
      {
        hidden: existing.hidden,
        publishedAt: existing.publishedAt,
        _creationTime: creationTime,
      },
      updates.hidden,
    );
    if (publishedAt !== undefined) {
      filtered.publishedAt = publishedAt;
    }
  }
  if (Object.keys(filtered).length > 0) {
    await links().updateOne({ _id: oid }, { $set: filtered });
  }
  return serialize(await links().findOne({ _id: oid }));
}

export async function remove(id: string) {
  const oid = toId(id);
  if (!oid) return;
  await links().deleteOne({ _id: oid });
  await col<LinkCommentDoc>("linkComments").deleteMany({ linkId: oid.toString() });
}
