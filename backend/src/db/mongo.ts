import {
  MongoClient,
  ObjectId,
  type Collection,
  type Db,
  type Document,
  type Filter,
  type WithId,
} from "mongodb";

const MONGODB_URI =
  process.env.MONGODB_URI || "mongodb://mongodb:27017/holdmymail";

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectMongo(): Promise<Db> {
  if (db) return db;

  client = new MongoClient(MONGODB_URI);
  await client.connect();
  db = client.db();
  await ensureIndexes(db);
  console.log(`Connected to MongoDB (${db.databaseName})`);
  return db;
}

export async function closeMongo() {
  await client?.close();
  client = null;
  db = null;
}

export function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === 11000;
}

export function getDb(): Db {
  if (!db) {
    throw new Error("MongoDB is not connected. Call connectMongo() first.");
  }
  return db;
}

export function col<T extends Document>(name: string): Collection<T> {
  return getDb().collection<T>(name);
}

export function toId(id: string | ObjectId): ObjectId | null {
  try {
    return typeof id === "string" ? new ObjectId(id) : id;
  } catch {
    return null;
  }
}

export function toIds(ids: readonly (string | ObjectId)[]): ObjectId[] {
  const seen = new Set<string>();
  const out: ObjectId[] = [];
  for (const id of ids) {
    const oid = toId(id);
    if (!oid) continue;
    const hex = oid.toHexString();
    if (seen.has(hex)) continue;
    seen.add(hex);
    out.push(oid);
  }
  return out;
}

export function stripUndefined<T extends Record<string, unknown>>(
  obj: T,
): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as Partial<T>;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function convertValue(value: unknown): unknown {
  if (value instanceof ObjectId) return value.toString();
  if (Array.isArray(value)) return value.map(convertValue);
  if (value && typeof value === "object" && value.constructor === Object) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = convertValue(v);
    }
    return out;
  }
  return value;
}

export type Serialized<T> = T & { _id: string; _creationTime: number };

export function serialize<T extends Document>(
  doc: WithId<T> | null | undefined,
): Serialized<T> | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  const converted = convertValue(rest) as T;
  return {
    ...converted,
    _id: _id.toString(),
    _creationTime:
      (doc as { _creationTime?: number })._creationTime ??
      _id.getTimestamp().getTime(),
  };
}

export function serializeMany<T extends Document>(
  docs: WithId<T>[],
): Serialized<T>[] {
  return docs.map((d) => serialize(d)!);
}

export async function paginateByUser<T extends Document>(
  collection: Collection<T>,
  userId: string,
  numItems: number,
  cursor: string | null,
  extraFilter: Record<string, unknown> = {},
  projection?: Document,
): Promise<{
  page: Serialized<T>[];
  continueCursor: string;
  isDone: boolean;
}> {
  const safeLimit = Math.max(1, Math.min(Math.floor(numItems) || 25, 100));
  const filter: Record<string, unknown> = { ...extraFilter, userId };
  if (cursor) {
    const oid = toId(cursor);
    if (oid) filter._id = { $lt: oid };
  }

  const docs = await collection
    .find(filter as Filter<T>, projection ? { projection } : undefined)
    .sort({ _id: -1 })
    .limit(safeLimit + 1)
    .toArray();

  const hasMore = docs.length > safeLimit;
  const pageDocs = hasMore ? docs.slice(0, safeLimit) : docs;
  const page = serializeMany(pageDocs as WithId<T>[]);
  const continueCursor = page.length ? page[page.length - 1]._id : "";

  return { page, continueCursor, isDone: !hasMore };
}

async function ensureIndexes(database: Db) {
  await database.collection("users").createIndexes([
    { key: { email: 1 }, unique: true },
    { key: { username: 1 }, unique: true },
    { key: { stripeCustomerId: 1 }, unique: true, sparse: true },
    { key: { stripeSubscriptionId: 1 }, unique: true, sparse: true },
  ]);
  await database
    .collection("stripeWebhookEvents")
    .createIndex({ eventId: 1 }, { unique: true });
  for (const name of ["tokens", "verificationTokens", "passwordResetTokens"]) {
    const collection = database.collection(name);
    await collection.createIndexes([
      { key: { token: 1 }, unique: true },
      { key: { userId: 1 } },
      { key: { expireDate: 1 }, expireAfterSeconds: 0 },
    ]);
    await collection.updateMany(
      { expireDate: { $exists: false }, expiresAt: { $type: "number" } },
      [{ $set: { expireDate: { $toDate: "$expiresAt" } } }],
    );
  }
  await database.collection("tags").createIndexes([
    { key: { userId: 1 } },
    { key: { userId: 1, name: 1 }, unique: true },
  ]);
  await database.collection("senders").createIndexes([
    { key: { userId: 1 } },
    { key: { userId: 1, email: 1 } },
    // Legacy senders can share an address and have distinct user-managed settings.
    { key: { email: 1, userId: 1 }, unique: true, partialFilterExpression: { inboundManaged: true } },
    { key: { userId: 1, tagIds: 1 } },
  ]);
  await database.collection("emails").createIndexes([
    { key: { userId: 1 } },
    { key: { userId: 1, _id: -1 } },
    { key: { userId: 1, delivered: 1 } },
    { key: { senderId: 1 } },
    { key: { userId: 1, senderId: 1 } },
    { key: { userId: 1, fromEmail: 1 } },
    { key: { delivered: 1, scheduledFor: 1 } },
    // Reversed key order lets the replacement build alongside the legacy indexes.
    { key: { messageId: 1, userId: 1 }, unique: true, partialFilterExpression: { messageId: { $type: "string" } } },
  ]);
  for (const name of ["messageId_1", "userId_1_messageId_1"]) {
    try {
      await database.collection("emails").dropIndex(name);
    } catch (err) {
      if (!(err && typeof err === "object" && "code" in err && err.code === 27)) throw err;
    }
  }
  const digestsCol = database.collection("digests");
  let existingDigestIndexes: Array<{
    name?: string;
    unique?: boolean;
    key?: Record<string, unknown>;
    partialFilterExpression?: Record<string, unknown>;
  }> = [];
  try {
    existingDigestIndexes = await digestsCol.indexes();
  } catch (err) {
    if (!(err && typeof err === "object" && "code" in err && err.code === 26)) throw err;
  }
  const targetActiveIndex = existingDigestIndexes.find(
    (idx) =>
      idx.unique === true &&
      idx.key?.userId === 1 &&
      Object.keys(idx.key).length === 1 &&
      idx.partialFilterExpression?.activeDelivery === true &&
      Object.keys(idx.partialFilterExpression).length === 1,
  );
  if (!targetActiveIndex) {
    await digestsCol.updateMany(
      { deliveryState: { $in: ["pending", "sending", "accepted"] }, activeDelivery: { $ne: true } },
      { $set: { activeDelivery: true } },
    );
    await digestsCol.updateMany(
      { deliveryState: { $nin: ["pending", "sending", "accepted"] }, activeDelivery: { $exists: true } },
      { $unset: { activeDelivery: "" } },
    );
    const dupActiveUsers = await digestsCol
      .aggregate<{ _id: string; docs: Array<{ _id: ObjectId; deliveryState?: string }> }>([
        { $match: { activeDelivery: true } },
        { $sort: { _id: -1 } },
        { $group: { _id: "$userId", count: { $sum: 1 }, docs: { $push: { _id: "$_id", deliveryState: "$deliveryState" } } } },
        { $match: { count: { $gt: 1 } } },
      ])
      .toArray();
    const stateRank = (state?: string) => (state === "accepted" ? 3 : state === "sending" ? 2 : 1);
    for (const group of dupActiveUsers) {
      const sorted = [...group.docs].sort((a, b) => stateRank(b.deliveryState) - stateRank(a.deliveryState));
      const extras = sorted.slice(1);
      const conflictingInFlight = extras.filter((d) => d.deliveryState !== "pending");
      if (conflictingInFlight.length > 0) {
        throw new Error(
          `Multiple in-flight digests exist for user ${group._id}: ${sorted.map((d) => `${d._id.toHexString()}(${d.deliveryState})`).join(", ")}`,
        );
      }
      const dedupeResult = await digestsCol.updateMany(
        { _id: { $in: extras.map((d) => d._id) }, deliveryState: "pending" },
        { $set: { deliveryState: "superseded" }, $unset: { summaryHtml: "", sendAttemptedAt: "", activeDelivery: "" } },
      );
      if (dedupeResult.modifiedCount !== extras.length) {
        throw new Error(
          `Concurrent digest state change during startup dedupe for user ${group._id} (expected ${extras.length}, updated ${dedupeResult.modifiedCount})`,
        );
      }
    }
  }
  await digestsCol.createIndexes([
    { key: { userId: 1 } },
    { key: { userId: 1, _id: -1 } },
    { key: { userId: 1, sentAt: -1 } },
    ...(!targetActiveIndex
      ? [
          {
            key: { userId: 1 },
            name: "userId_1_active_delivery_v2",
            unique: true,
            partialFilterExpression: { activeDelivery: true },
          },
        ]
      : []),
  ]);
  const legacyActiveIndex = existingDigestIndexes.find(
    (idx) => idx.name === "userId_1_active_delivery" && idx !== targetActiveIndex,
  );
  if (legacyActiveIndex) {
    try {
      await digestsCol.dropIndex("userId_1_active_delivery");
    } catch (err) {
      if (!(err && typeof err === "object" && "code" in err && err.code === 27)) throw err;
    }
  }
  await database.collection("links").createIndexes([
    { key: { userId: 1 } },
    { key: { userId: 1, _id: -1 } },
    { key: { userId: 1, publishedAt: -1 } },
    { key: { userId: 1, tagIds: 1 } },
    { key: { userId: 1, url: 1 } },
  ]);
  await database.collection("linkComments").createIndexes([
    { key: { linkId: 1, _id: 1 } },
    { key: { parentId: 1 } },
    { key: { userId: 1 } },
  ]);
  await database.collection("apiKeys").createIndexes([
    { key: { keyHash: 1 }, unique: true },
    { key: { userId: 1, _id: -1 } },
  ]);
  await database.collection("documents").createIndexes([
    { key: { userId: 1 } },
    { key: { userId: 1, _id: -1 } },
    { key: { userId: 1, _creationTime: -1 } },
    { key: { userId: 1, tagIds: 1 } },
    { key: { scheduledFor: 1, deliveredInDigestAt: 1 } },
  ]);
}
