import { col, paginateByUser, serialize, serializeMany, toId } from "./mongo";
import type { DigestDoc } from "./types";

const digests = () => col<DigestDoc>("digests");

/** Exclude heavy htmlBody from listing and latest-timestamp queries */
const LIST_PROJECTION = { htmlBody: 0 };

export async function getLatestByUser(userId: string) {
  const doc = await digests()
    .find({ userId, htmlBody: { $ne: "" } }, { projection: LIST_PROJECTION })
    .sort({ sentAt: -1 })
    .limit(1)
    .next();
  return serialize(doc);
}

export async function create(args: {
  userId: string;
  emailIds: string[];
  subject: string;
  htmlBody: string;
  emailCount: number;
  sentAt: number;
}) {
  const result = await digests().insertOne({
    ...args,
    _creationTime: args.sentAt,
  });
  return serialize(await digests().findOne({ _id: result.insertedId }));
}

export async function updateHtmlBody(id: string, htmlBody: string) {
  const oid = toId(id);
  if (!oid) return null;
  await digests().updateOne({ _id: oid }, { $set: { htmlBody } });
  return serialize(await digests().findOne({ _id: oid }));
}

export async function listByUser(userId: string) {
  const docs = await digests()
    .find({ userId }, { projection: LIST_PROJECTION })
    .sort({ sentAt: -1 })
    .toArray();
  return serializeMany(docs);
}

export async function paginatedListByUser(
  userId: string,
  numItems: number,
  cursor: string | null,
) {
  return paginateByUser(digests(), userId, numItems, cursor, {}, LIST_PROJECTION);
}

export async function getById(id: string) {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await digests().findOne({ _id: oid }));
}

export async function remove(id: string) {
  const oid = toId(id);
  if (!oid) return;
  await digests().deleteOne({ _id: oid });
}
