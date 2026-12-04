import { isDuplicateKey, col, serialize, serializeMany, toId } from "./mongo";
import { removeBySender } from "./emails";
import type { SenderDoc } from "./types";

const senders = () => col<SenderDoc>("senders");

export async function create(args: {
  userId: string;
  email: string;
  name: string;
  color?: string;
  faviconUrl?: string;
  tagIds?: string[];
  digestFrequency?: string;
  digestDay?: string;
  digestTime?: string;
}) {
  const result = await senders().insertOne({
    ...args,
    color: args.color ?? "#0066cc",
    _creationTime: Date.now(),
  });
  return serialize(await senders().findOne({ _id: result.insertedId }));
}

export async function getOrCreateInbound(userId: string, email: string, name: string) {
  try {
    const doc = await senders().findOneAndUpdate(
      { userId, email },
      { $setOnInsert: { userId, email, name, color: "#0066cc", inboundManaged: true, _creationTime: Date.now() } },
      { upsert: true, returnDocument: "after", sort: { _id: 1 } },
    );
    return serialize(doc);
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const winner = await getByUserAndEmail(userId, email);
    if (!winner) throw err;
    return winner;
  }
}

export async function listByUser(userId: string) {
  return serializeMany(await senders().find({ userId }).toArray());
}

export async function getById(id: string) {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await senders().findOne({ _id: oid }));
}

export async function getByUserAndEmail(userId: string, email: string) {
  if (typeof userId !== "string" || typeof email !== "string" || !email) {
    return null;
  }
  return serialize(await senders().findOne({ userId, email }));
}

/** Distinct tag IDs used across a user's email senders */
export async function distinctTagIds(userId: string): Promise<string[]> {
  const ids = await senders().distinct("tagIds", { userId });
  return ids.filter((id): id is string => typeof id === "string");
}

/** Find a user's senders tagged with at least one of the given tag IDs */
export async function findByUserAndTagIds(userId: string, tagIds: string[]) {
  if (tagIds.length === 0) return [];
  return serializeMany(
    await senders().find({ userId, tagIds: { $in: tagIds } }).toArray(),
  );
}

/** Find a user's senders matching any of the given sender IDs or email addresses */
export async function findForEmails(
  userId: string,
  senderIds: string[],
  fromEmails: string[],
) {
  const oids = senderIds
    .map(toId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  const emails = fromEmails.filter(Boolean);
  const orConditions: Record<string, unknown>[] = [];
  if (oids.length > 0) orConditions.push({ _id: { $in: oids } });
  if (emails.length > 0) orConditions.push({ email: { $in: emails } });
  if (orConditions.length === 0) return [];

  return serializeMany(
    await senders().find({ userId, $or: orConditions }).toArray(),
  );
}

export async function update(
  id: string,
  updates: Partial<
    Pick<
      SenderDoc,
      | "email"
      | "name"
      | "color"
      | "faviconUrl"
      | "tagIds"
      | "digestFrequency"
      | "digestDay"
      | "digestTime"
    >
  >,
) {
  const oid = toId(id);
  if (!oid) return null;
  const existing = await senders().findOne({ _id: oid });
  const filtered = Object.fromEntries(
    Object.entries(updates).filter(([, v]) => v !== undefined),
  );
  if (existing && !existing.color && !filtered.color) {
    filtered.color = "#0066cc";
  }
  if (Object.keys(filtered).length > 0) {
    await senders().updateOne({ _id: oid }, { $set: filtered });
  }
  return serialize(await senders().findOne({ _id: oid }));
}

export async function remove(id: string) {
  await removeBySender(id);
  const oid = toId(id);
  if (!oid) return;
  await senders().deleteOne({ _id: oid });
}
