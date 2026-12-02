import type { Filter, ObjectId } from "mongodb";
import { col, paginateByUser, serialize, serializeMany, toId } from "./mongo";
import type { DigestDoc } from "./types";

const digests = () => col<DigestDoc>("digests");

/** Exclude heavy htmlBody from listing and latest-timestamp queries */
const LIST_PROJECTION = { htmlBody: 0, summaryHtml: 0 };
const SENT: Filter<DigestDoc> = {
  deliveryState: { $nin: ["pending", "sending", "superseded"] },
  htmlBody: { $ne: "" },
};

export async function getLatestByUser(userId: string) {
  const doc = await digests()
    .find({ userId, ...SENT }, { projection: LIST_PROJECTION })
    .sort({ sentAt: -1 })
    .limit(1)
    .next();
  return serialize(doc);
}

export function pendingByUser(userId: string) {
  return digests().findOne(
    { userId, deliveryState: { $in: ["pending", "sending", "accepted"] } },
    { projection: { htmlBody: 0 }, sort: { _id: -1 } },
  );
}

export function listPending() {
  return digests()
    .find(
      { deliveryState: { $in: ["pending", "sending", "accepted"] } },
      { projection: { htmlBody: 0 } },
    )
    .sort({ _id: 1 })
    .toArray();
}

export async function prepare(id: ObjectId, digest: Omit<DigestDoc, "_creationTime">) {
  await digests().insertOne({
    ...digest,
    _id: id,
    deliveryState: "pending",
    activeDelivery: true,
    _creationTime: digest.sentAt,
  });
}

export async function markSending(id: ObjectId): Promise<boolean> {
  const result = await digests().updateOne(
    { _id: id, deliveryState: "pending" },
    { $set: { deliveryState: "sending", sendAttemptedAt: Date.now() } },
  );
  return result.matchedCount === 1;
}

export async function markPending(id: ObjectId) {
  await digests().updateOne(
    { _id: id, deliveryState: "sending" },
    { $set: { deliveryState: "pending" }, $unset: { sendAttemptedAt: "" } },
  );
}

export async function markAccepted(id: ObjectId): Promise<boolean> {
  const result = await digests().updateOne(
    { _id: id, deliveryState: { $in: ["pending", "sending"] } },
    { $set: { deliveryState: "accepted" }, $unset: { summaryHtml: "", sendAttemptedAt: "" } },
  );
  return result.matchedCount === 1;
}

export async function supersede(id: ObjectId) {
  await digests().updateOne(
    { _id: id, deliveryState: { $in: ["pending", "sending"] } },
    {
      $set: { deliveryState: "superseded" },
      $unset: { summaryHtml: "", sendAttemptedAt: "", activeDelivery: "" },
    },
  );
}

export async function finishDelivery(id: ObjectId): Promise<boolean> {
  const result = await digests().updateOne(
    { _id: id, deliveryState: "accepted" },
    { $unset: { deliveryState: "", activeDelivery: "" } },
  );
  return result.matchedCount === 1;
}

export async function listByUser(userId: string) {
  const docs = await digests()
    .find({ userId, ...SENT }, { projection: LIST_PROJECTION })
    .sort({ sentAt: -1 })
    .toArray();
  return serializeMany(docs);
}

export async function paginatedListByUser(
  userId: string,
  numItems: number,
  cursor: string | null,
) {
  return paginateByUser(digests(), userId, numItems, cursor, SENT, LIST_PROJECTION);
}

export async function getById(id: string) {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await digests().findOne({ _id: oid }, { projection: { summaryHtml: 0 } }));
}

export async function remove(id: string) {
  const oid = toId(id);
  if (!oid) return;
  await digests().deleteOne({ _id: oid });
}
