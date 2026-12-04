import { col, paginateByUser, serialize, serializeMany, toId } from "./mongo";
import { extractEmailExcerpt, extractEmailPreviewImage } from "../emails/digestItems";
import type { EmailDoc } from "./types";

const emails = () => col<EmailDoc>("emails");

/** Exclude heavy body fields for list and scheduling queries */
const LIST_PROJECTION = { htmlBody: 0, textBody: 0 };

export async function create(
  args: Omit<EmailDoc, "read" | "delivered" | "_creationTime"> & {
    scheduledFor?: number;
  },
) {
  const result = await emails().insertOne({
    ...args,
    read: false,
    delivered: false,
    _creationTime: Date.now(),
  });
  return serialize(await emails().findOne({ _id: result.insertedId }));
}

export async function countUnread(userId: string): Promise<number> {
  return emails().countDocuments({
    userId,
    read: { $ne: true },
    subject: { $regex: "confirm", $options: "i" },
  });
}

export async function listByUser(
  userId: string,
  extraFilter: Record<string, unknown> = {},
) {
  const docs = await emails()
    .find({ ...extraFilter, userId }, { projection: LIST_PROJECTION })
    .sort({ _id: -1 })
    .toArray();
  return serializeMany(docs);
}

/** Lightweight listing (no bodies) of a user's emails from one sender */
export async function listSummariesBySender(
  userId: string,
  senderId: string,
  fromEmail: string,
) {
  const docs = await emails()
    .find(
      { userId, $or: [{ senderId }, { fromEmail }] },
      { projection: { subject: 1, date: 1, read: 1, _creationTime: 1 } },
    )
    .sort({ _id: -1 })
    .toArray();
  return docs.map((d) => ({
    _id: d._id.toString(),
    subject: d.subject,
    date: d.date,
    read: Boolean(d.read),
    _creationTime: d._creationTime ?? d._id.getTimestamp().getTime(),
  }));
}

export async function paginatedListByUser(
  userId: string,
  numItems: number,
  cursor: string | null,
  extraFilter: Record<string, unknown> = {},
) {
  return paginateByUser(
    emails(),
    userId,
    numItems,
    cursor,
    extraFilter,
    LIST_PROJECTION,
  );
}

export async function getByMessageId(messageId: string, userId?: string) {
  if (typeof messageId !== "string" || !messageId) return null;
  const filter: Record<string, unknown> = { messageId };
  if (typeof userId === "string" && userId) filter.userId = userId;
  return serialize(await emails().findOne(filter));
}

export async function getById(id: string) {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await emails().findOne({ _id: oid }));
}

export async function schedule(
  emailIds: string[],
  scheduledFor: number,
  userId: string,
) {
  const oids = emailIds
    .map(toId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  if (oids.length === 0) return [];

  const filter = {
    _id: { $in: oids },
    userId,
    delivered: { $ne: true },
  };
  await emails().updateMany(filter, { $set: { scheduledFor } });
  const docs = await emails()
    .find(filter, { projection: LIST_PROJECTION })
    .toArray();
  return serializeMany(docs);
}

export async function remove(id: string) {
  const oid = toId(id);
  if (!oid) return;
  await emails().deleteOne({ _id: oid });
}

export async function removeMany(ids: string[], userId: string): Promise<number> {
  const oids = ids
    .map(toId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  if (oids.length === 0) return 0;
  const result = await emails().deleteMany({ _id: { $in: oids }, userId });
  return result.deletedCount;
}

/** Marks a user's email read; returns false if it doesn't exist or isn't theirs */
export async function markRead(id: string, userId: string) {
  const oid = toId(id);
  if (!oid) return false;

  const email = await emails().findOneAndUpdate(
    { _id: oid, userId },
    { $set: { read: true } },
    { projection: { subject: 1 } },
  );
  if (!email) return false;

  if (/confirm/i.test(email.subject || "")) {
    await emails().updateOne({ _id: oid }, { $unset: { scheduledFor: "" } });
  }
  return true;
}

export async function markUnread(id: string, userId: string) {
  const oid = toId(id);
  if (!oid) return false;
  const result = await emails().updateOne({ _id: oid, userId }, { $set: { read: false } });
  return result.matchedCount > 0;
}

export async function getReadStates(ids: string[], userId: string) {
  const oids = ids.map(toId).filter((id) => id !== null);
  const docs = await emails().find({ _id: { $in: oids }, userId }, { projection: { read: 1 } }).toArray();
  return new Map(docs.map(doc => [doc._id.toString(), Boolean(doc.read)]));
}

export async function getDigestMeta(ids: string[], userId: string) {
  const oids = ids.map(toId).filter((id) => id !== null);
  if (oids.length === 0) {
    return new Map<
      string,
      { read: boolean; previewImage?: string; excerpt?: string; senderId?: string; fromEmail?: string }
    >();
  }
  const docs = await emails()
    .find(
      { _id: { $in: oids }, userId },
      { projection: { read: 1, htmlBody: 1, textBody: 1, senderId: 1, fromEmail: 1 } },
    )
    .toArray();
  return new Map(
    docs.map((doc) => [
      doc._id.toString(),
      {
        read: Boolean(doc.read),
        previewImage: extractEmailPreviewImage(doc.htmlBody),
        excerpt: extractEmailExcerpt(doc.textBody, doc.htmlBody),
        senderId: doc.senderId,
        fromEmail: doc.fromEmail,
      },
    ]),
  );
}

export async function getDueEmails() {
  const now = Date.now();
  const docs = await emails()
    .find(
      {
        delivered: { $ne: true },
        scheduledFor: { $lte: now },
      },
      { projection: LIST_PROJECTION },
    )
    .toArray();
  return serializeMany(docs);
}

export async function listUndeliveredByUser(userId: string) {
  const docs = await emails()
    .find(
      { userId, delivered: { $ne: true } },
      { projection: { senderId: 1, delivered: 1 } },
    )
    .toArray();
  return serializeMany(docs);
}

export async function setScheduledFor(
  emailIds: string[],
  scheduledFor: number | undefined,
) {
  const oids = emailIds
    .map(toId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  if (oids.length === 0) return;
  const filter = { _id: { $in: oids }, delivered: { $ne: true } };
  if (scheduledFor === undefined) {
    await emails().updateMany(filter, { $unset: { scheduledFor: "" } });
    return;
  }
  await emails().updateMany(filter, { $set: { scheduledFor } });
}

export async function markEmailsDelivered(emailIds: string[]) {
  const oids = emailIds.map(toId).filter((id): id is NonNullable<typeof id> => !!id);
  if (oids.length === 0) return;
  await emails().updateMany({ _id: { $in: oids } }, { $set: { delivered: true } });
}

export async function removeBySender(senderId: string) {
  await emails().deleteMany({ senderId });
}
