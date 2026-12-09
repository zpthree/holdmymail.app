import crypto from "crypto";
import { col, serialize, serializeMany, toId, type Serialized } from "./mongo";
import type { ApiKeyDoc, ApiKeyScope } from "./types";

const apiKeysCol = () => col<ApiKeyDoc>("apiKeys");

export const API_KEY_PREFIX = "hmm_";

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function generateRawApiKey(): string {
  return `${API_KEY_PREFIX}${crypto.randomBytes(24).toString("base64url")}`;
}

export type PublicApiKey = Omit<Serialized<ApiKeyDoc>, "keyHash">;

function toPublic(doc: Serialized<ApiKeyDoc>): PublicApiKey {
  const { keyHash: _hash, ...rest } = doc;
  return rest;
}

export async function create(input: {
  userId: string;
  name: string;
  scopes?: ApiKeyScope[];
}): Promise<{ key: PublicApiKey; token: string }> {
  const token = generateRawApiKey();
  const keyHash = hashApiKey(token);
  const keyPrefix = token.slice(0, 12);
  const now = Date.now();
  const doc: ApiKeyDoc = {
    userId: input.userId,
    name: input.name,
    keyPrefix,
    keyHash,
    scopes: input.scopes ?? ["mcp:write"],
    _creationTime: now,
  };
  const result = await apiKeysCol().insertOne(doc);
  const inserted = serialize({ ...doc, _id: result.insertedId })!;
  return { key: toPublic(inserted), token };
}

export async function listByUser(userId: string): Promise<PublicApiKey[]> {
  const docs = await apiKeysCol()
    .find({ userId, revokedAt: { $exists: false } })
    .sort({ _id: -1 })
    .toArray();
  return serializeMany(docs).map(toPublic);
}

export async function findActiveByToken(rawToken: string): Promise<Serialized<ApiKeyDoc> | null> {
  if (!rawToken.startsWith(API_KEY_PREFIX)) return null;
  const keyHash = hashApiKey(rawToken);
  const doc = await apiKeysCol().findOne({
    keyHash,
    revokedAt: { $exists: false },
  });
  return serialize(doc);
}

export async function touchLastUsed(id: string): Promise<void> {
  const oid = toId(id);
  if (!oid) return;
  await apiKeysCol().updateOne({ _id: oid }, { $set: { lastUsedAt: Date.now() } });
}

export async function revoke(id: string, userId: string): Promise<boolean> {
  const oid = toId(id);
  if (!oid) return false;
  const result = await apiKeysCol().updateOne(
    { _id: oid, userId, revokedAt: { $exists: false } },
    { $set: { revokedAt: Date.now() } },
  );
  return result.modifiedCount === 1;
}

export async function revokeAllByUser(userId: string): Promise<void> {
  await apiKeysCol().updateMany(
    { userId, revokedAt: { $exists: false } },
    { $set: { revokedAt: Date.now() } },
  );
}
