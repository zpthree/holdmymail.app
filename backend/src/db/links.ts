import { col, paginateByUser, serialize, serializeMany, toId } from "./mongo";
import type { LinkDoc } from "./types";

const withoutScreenshot = { screenshot: 0 };
const links = () => col<LinkDoc>("links");

function isHashRoute(hash: string): boolean {
  return hash.startsWith("#/") || hash.startsWith("#!");
}

/**
 * Canonicalize a URL for comparison:
 * - Lowercases protocol and hostname, drops default ports (handled by URL)
 * - Strips non-route hash fragments (keeps `#/...` and `#!...`)
 * - Removes trailing slashes on non-root paths
 */
export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const u = new URL(trimmed);
    if (u.hash && !isHashRoute(u.hash)) {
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

    if (parsed.hash && !isHashRoute(parsed.hash)) {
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
    .find({ userId, url: { $in: candidates } }, { projection: withoutScreenshot })
    .sort({ _id: -1 })
    .limit(1)
    .next();
  return serialize(doc);
}

export async function getPreviewImages(userId: string, urls: string[], publicOnly: boolean) {
  const docs = await links().find({
    userId,
    url: { $in: [...new Set(urls.flatMap(getUrlMatchCandidates))] },
    ogImage: { $regex: /^https?:\/\//i },
    ...buildFilter({ publicOnly }),
  }, { projection: { url: 1, ogImage: 1 } }).toArray();
  return new Map(docs.map(doc => [normalizeUrl(doc.url), doc.ogImage]));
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

export async function listByUserSince(userId: string, since: number, through: number, filter: LinkListFilter = {}) {
  const docs = await links()
    .find({ userId, ...buildFilter(filter), _creationTime: { $gt: since, $lte: through } }, { projection: withoutScreenshot })
    .sort({ _id: -1 })
    .toArray();
  return serializeMany(docs);
}

export async function create(args: Omit<LinkDoc, "_creationTime">) {
  const result = await links().insertOne({
    ...args,
    _creationTime: Date.now(),
  });
  return serialize(await links().findOne({ _id: result.insertedId }, { projection: withoutScreenshot }));
}

export async function listByUser(userId: string) {
  const docs = await links().find({ userId }, { projection: withoutScreenshot }).sort({ _id: -1 }).toArray();
  return serializeMany(docs);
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
  return paginateByUser(
    links(),
    userId,
    numItems,
    cursor,
    buildFilter(listFilter),
    withoutScreenshot,
  );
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
  const oids = ids
    .map(toId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  if (oids.length === 0) return 0;
  const result = await links().updateMany(
    { _id: { $in: oids }, userId },
    { $set: { hidden } },
  );
  return result.matchedCount;
}

export async function getPublicById(userId: string, id: string) {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await links().findOne(
    { _id: oid, userId, hidden: { $ne: true } },
    { projection: withoutScreenshot },
  ));
}

export async function getById(id: string) {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await links().findOne({ _id: oid }));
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
    >
  >,
) {
  const oid = toId(id);
  if (!oid) return null;
  const filtered = Object.fromEntries(
    Object.entries(updates).filter(([, v]) => v !== undefined),
  );
  if (Object.keys(filtered).length > 0) {
    await links().updateOne({ _id: oid }, { $set: filtered });
  }
  return serialize(await links().findOne({ _id: oid }));
}

export async function remove(id: string) {
  const oid = toId(id);
  if (!oid) return;
  await links().deleteOne({ _id: oid });
}
