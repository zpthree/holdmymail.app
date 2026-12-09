import crypto from "crypto";
import type { Filter, ObjectId } from "mongodb";
import { hasActiveSubscription } from "../billing/subscription";
import {
  col,
  paginateByUser,
  serialize,
  serializeMany,
  stripUndefined,
  toId,
  type Serialized,
} from "./mongo";
import * as usersDb from "./users";
import type { DocumentDoc } from "./types";

const documentsCol = () => col<DocumentDoc>("documents");

export const MAX_DOCUMENT_TITLE_LENGTH = 200;
export const MAX_DOCUMENT_BODY_LENGTH = 500_000;

export function stripMarkdownForSnippet(markdown: string, maxLen = 180): string {
  // Bound input work for short snippets while avoiding quadratic backtracking
  const bounded = maxLen < 2000 && markdown.length > maxLen * 8 ? markdown.slice(0, maxLen * 8) : markdown;
  const plain = bounded
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/!\[([^[\]\n]*)\]\([^()\n]+\)/g, "$1")
    .replace(/\[([^[\]\n]+)\]\([^()\n]+\)/g, "$1")
    .replace(/^#{1,6}[ \t]+/gm, "")
    .replace(/^>[ \t]?/gm, "")
    .replace(/^[ \t]*[-*+][ \t]+(\[[ xX]\][ \t]+)?/gm, "")
    .replace(/^[ \t]*\d+\.[ \t]+/gm, "")
    .replace(/[*_~|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).trimEnd()}…`;
}

export type PublicDocument = Omit<Serialized<DocumentDoc>, "privateShareKey">;

export type DocumentListItem = Omit<PublicDocument, "body"> & {
  snippet: string;
};

export function toPublicDocument(doc: Serialized<DocumentDoc>): PublicDocument {
  const { privateShareKey: _key, ...rest } = doc;
  return rest;
}

export function toDocumentListItem(doc: Serialized<DocumentDoc>): DocumentListItem {
  const { body, privateShareKey: _key, ...rest } = doc;
  return {
    ...rest,
    snippet: stripMarkdownForSnippet(body),
  };
}

export async function create(input: {
  userId: string;
  title: string;
  body: string;
  tagIds?: string[];
  scheduledFor?: number;
  source: "mcp" | "web";
}): Promise<Serialized<DocumentDoc>> {
  const now = Date.now();
  const doc: DocumentDoc = {
    userId: input.userId,
    title: input.title,
    body: input.body,
    ...(input.tagIds?.length ? { tagIds: input.tagIds } : {}),
    ...(input.scheduledFor !== undefined ? { scheduledFor: input.scheduledFor } : {}),
    source: input.source,
    updatedAt: now,
    _creationTime: now,
  };
  const result = await documentsCol().insertOne(doc);
  return serialize({ ...doc, _id: result.insertedId })!;
}

export async function getById(id: string): Promise<Serialized<DocumentDoc> | null> {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await documentsCol().findOne({ _id: oid }));
}

export async function listByUser(userId: string): Promise<Serialized<DocumentDoc>[]> {
  const docs = await documentsCol()
    .find({ userId })
    .sort({ _id: -1 })
    .toArray();
  return serializeMany(docs);
}

export async function paginatedListByUser(
  userId: string,
  numItems: number,
  cursor: string | null,
  options?: { tagIds?: string[] },
) {
  const extra: Filter<DocumentDoc> =
    options?.tagIds !== undefined ? { tagIds: { $in: options.tagIds } } : {};
  return paginateByUser(documentsCol(), userId, numItems, cursor, extra);
}

export async function distinctTagIds(userId: string): Promise<string[]> {
  const values = await documentsCol().distinct("tagIds", { userId });
  return values.filter((v): v is string => typeof v === "string" && v.length > 0);
}

export async function listByUserSince(
  userId: string,
  sinceMs: number,
  untilMs: number,
): Promise<Serialized<DocumentDoc>[]> {
  const docs = await documentsCol()
    .find({
      userId,
      _creationTime: { $gt: sinceMs, $lte: untilMs },
    })
    .sort({ _creationTime: -1 })
    .toArray();
  return serializeMany(docs);
}

/**
 * Notes eligible for a digest sent at `untilMs`:
 * 1. Explicitly scheduled notes whose `scheduledFor <= untilMs` and not yet delivered.
 * 2. Unscheduled notes created in `(sinceMs, untilMs]`.
 * Notes scheduled for a future time (`scheduledFor > untilMs`) wait for that digest.
 */
export async function listForDigest(
  userId: string,
  sinceMs: number,
  untilMs: number,
): Promise<Serialized<DocumentDoc>[]> {
  const docs = await documentsCol()
    .find({
      userId,
      $or: [
        {
          scheduledFor: { $lte: untilMs },
          deliveredInDigestAt: { $exists: false },
        },
        {
          scheduledFor: { $exists: false },
          _creationTime: { $gt: sinceMs, $lte: untilMs },
        },
      ],
    })
    .sort({ _creationTime: -1 })
    .toArray();
  return serializeMany(docs);
}

export async function getDueScheduled(now = Date.now()): Promise<Serialized<DocumentDoc>[]> {
  const docs = await documentsCol()
    .find({
      scheduledFor: { $lte: now },
      deliveredInDigestAt: { $exists: false },
    })
    .sort({ scheduledFor: 1 })
    .toArray();
  return serializeMany(docs);
}

export async function markDeliveredInDigest(ids: string[], deliveredAt: number): Promise<void> {
  const oids = ids.map(toId).filter((id): id is ObjectId => id !== null);
  if (oids.length === 0) return;
  await documentsCol().updateMany(
    { _id: { $in: oids }, scheduledFor: { $exists: true } },
    { $set: { deliveredInDigestAt: deliveredAt } },
  );
}

export async function createPrivateShare(userId: string, id: string): Promise<string | null> {
  const _id = toId(id);
  if (!_id) return null;
  const doc = await documentsCol().findOneAndUpdate(
    { _id, userId },
    [{ $set: { privateShareKey: { $ifNull: ["$privateShareKey", crypto.randomUUID()] } } }],
    { returnDocument: "after", projection: { privateShareKey: 1 } },
  );
  return doc?.privateShareKey ?? null;
}

export async function getPrivateShare(id: string, key: string) {
  const _id = toId(id);
  if (!_id || !key) return null;
  const doc = serialize(
    await documentsCol().findOne(
      { _id, privateShareKey: key },
      { projection: { userId: 1, title: 1, body: 1, source: 1, updatedAt: 1, _creationTime: 1 } },
    ),
  );
  if (!doc) return null;
  const owner = await usersDb.getById(doc.userId);
  if (!owner || !hasActiveSubscription(owner)) return null;
  const { userId: _userId, ...publicDoc } = doc;
  return publicDoc;
}

export async function update(
  id: string,
  userId: string,
  fields: {
    title?: string;
    body?: string;
    tagIds?: string[];
    favorite?: boolean;
    scheduledFor?: number | null;
  },
): Promise<Serialized<DocumentDoc> | null> {
  const oid = toId(id);
  if (!oid) return null;
  const set = stripUndefined({
    title: fields.title,
    body: fields.body,
    tagIds: fields.tagIds,
    favorite: fields.favorite,
    scheduledFor: typeof fields.scheduledFor === "number" ? fields.scheduledFor : undefined,
    updatedAt: Date.now(),
  });
  const unset: Record<string, ""> = {};
  if (fields.scheduledFor === null) {
    unset.scheduledFor = "";
    unset.deliveredInDigestAt = "";
  } else if (typeof fields.scheduledFor === "number") {
    unset.deliveredInDigestAt = "";
  }
  const updateOp: Record<string, unknown> = { $set: set };
  if (Object.keys(unset).length > 0) {
    updateOp.$unset = unset;
  }
  const updated = await documentsCol().findOneAndUpdate(
    { _id: oid, userId },
    updateOp,
    { returnDocument: "after" },
  );
  return serialize(updated);
}

export async function scheduleMany(
  userId: string,
  ids: string[],
  scheduledFor: number | null,
): Promise<number> {
  const oids = ids.map(toId).filter((id): id is ObjectId => id !== null);
  if (oids.length === 0) return 0;
  const updateOp =
    scheduledFor === null
      ? {
          $set: { updatedAt: Date.now() },
          $unset: { scheduledFor: "", deliveredInDigestAt: "" },
        }
      : {
          $set: { scheduledFor, updatedAt: Date.now() },
          $unset: { deliveredInDigestAt: "" },
        };
  const result = await documentsCol().updateMany(
    { _id: { $in: oids }, userId },
    updateOp as never,
  );
  return result.matchedCount;
}

export async function remove(id: string, userId: string): Promise<boolean> {
  const oid = toId(id);
  if (!oid) return false;
  const result = await documentsCol().deleteOne({ _id: oid, userId });
  return result.deletedCount === 1;
}

export async function bulkRemove(userId: string, ids: string[]): Promise<number> {
  const oids = ids.map(toId).filter((id): id is ObjectId => id !== null);
  if (oids.length === 0) return 0;
  const result = await documentsCol().deleteMany({ _id: { $in: oids }, userId });
  return result.deletedCount;
}
