import type { ObjectId } from "mongodb";
import { isDuplicateKey, col, serialize, serializeMany, stripUndefined, toId, toIds } from "./mongo";
import { removeBySender } from "./emails";
import { sourceFavicon } from "../sourceFavicon";
import type { SenderDoc } from "./types";

const senders = () => col<SenderDoc>("senders");

export const SENDER_LIST_PROJECTION = { faviconCache: 0 } as const;
const withoutIcon = { projection: SENDER_LIST_PROJECTION };

export function buildSenderEmailOrFilter(
  matchedSenders: ReadonlyArray<{ _id: string; email?: string }>,
): Record<string, unknown>[] {
  if (matchedSenders.length === 0) return [];
  const senderIds = matchedSenders.map((s) => s._id);
  const senderEmails = matchedSenders
    .map((s) => s.email)
    .filter((email): email is string => Boolean(email));
  const orConditions: Record<string, unknown>[] = [
    { senderId: { $in: senderIds } },
  ];
  if (senderEmails.length > 0) {
    orConditions.push({ fromEmail: { $in: senderEmails } });
  }
  return orConditions;
}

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
  const faviconUrl = args.faviconUrl?.trim() || sourceFavicon(args.email) || undefined;
  const result = await senders().insertOne({
    ...args,
    ...(faviconUrl ? { faviconUrl } : {}),
    color: args.color ?? "#0066cc",
    _creationTime: Date.now(),
  });
  return serialize(await senders().findOne({ _id: result.insertedId }, withoutIcon));
}

export async function getOrCreateInbound(userId: string, email: string, name: string) {
  const faviconUrl = sourceFavicon(email) || undefined;
  try {
    const doc = await senders().findOneAndUpdate(
      { userId, email },
      {
        $setOnInsert: {
          userId,
          email,
          name,
          ...(faviconUrl ? { faviconUrl } : {}),
          color: "#0066cc",
          inboundManaged: true,
          _creationTime: Date.now(),
        },
      },
      { ...withoutIcon, upsert: true, returnDocument: "after", sort: { _id: 1 } },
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
  return serializeMany(await senders().find({ userId }, withoutIcon).toArray());
}

export async function getById(id: string) {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await senders().findOne({ _id: oid }, withoutIcon));
}

export async function getByUserAndEmail(userId: string, email: string) {
  if (typeof userId !== "string" || typeof email !== "string" || !email) {
    return null;
  }
  return serialize(await senders().findOne({ userId, email }, withoutIcon));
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
    await senders().find({ userId, tagIds: { $in: tagIds } }, withoutIcon).toArray(),
  );
}

/** Find a user's senders matching any of the given sender IDs or email addresses */
export async function findForEmails(
  userId: string,
  senderIds: string[],
  fromEmails: string[],
) {
  const oids = toIds(senderIds);
  const emails = fromEmails.filter(Boolean);
  const orConditions: Record<string, unknown>[] = [];
  if (oids.length > 0) orConditions.push({ _id: { $in: oids } });
  if (emails.length > 0) orConditions.push({ email: { $in: emails } });
  if (orConditions.length === 0) return [];

  return serializeMany(
    await senders().find({ userId, $or: orConditions }, withoutIcon).toArray(),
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
  const existing = await senders().findOne({ _id: oid }, withoutIcon);
  const filtered: Record<string, unknown> = stripUndefined(updates);
  if (existing && !existing.color && !filtered.color) {
    filtered.color = "#0066cc";
  }
  if (Object.keys(filtered).length > 0) {
    await senders().updateOne({ _id: oid }, { $set: filtered });
  }
  return serialize(await senders().findOne({ _id: oid }, withoutIcon));
}

export async function remove(id: string) {
  await removeBySender(id);
  const oid = toId(id);
  if (!oid) return;
  await senders().deleteOne({ _id: oid });
}


export async function getFaviconSource(id: string, userId: string) {
  const _id = toId(id);
  if (!_id) return null;
  return senders().findOne({ _id, userId }, { projection: { email: 1, faviconUrl: 1, faviconCache: 1 } });
}

export async function listAllFaviconSources() {
  return senders()
    .find({}, { projection: { email: 1, name: 1, faviconUrl: 1, faviconCache: 1 } })
    .toArray();
}

export async function saveFavicon(
  source: Pick<SenderDoc, "email" | "faviconUrl" | "faviconCache"> & { _id: ObjectId },
  url: string,
  image: string | null,
  faviconUrl?: string,
) {
  const nextFaviconUrl = faviconUrl ?? (source.faviconUrl?.trim() || url);
  const result = await senders().updateOne(
    {
      _id: source._id,
      email: source.email,
      faviconUrl: "faviconUrl" in source ? source.faviconUrl : { $exists: false },
      "faviconCache.timestamp": source.faviconCache?.timestamp ?? { $exists: false },
    },
    {
      $set: {
        faviconUrl: nextFaviconUrl,
        faviconCache: { url: nextFaviconUrl, image, timestamp: Date.now() },
      },
    },
  );
  return result.matchedCount > 0;
}
