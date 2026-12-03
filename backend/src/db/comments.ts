import { col, serialize, serializeMany, toId, type Serialized } from "./mongo";
import type { LinkCommentDoc } from "./types";

const linkComments = () => col<LinkCommentDoc>("linkComments");

export const MAX_COMMENT_LENGTH = 2000;

export async function listByLink(
  linkId: string,
): Promise<Serialized<LinkCommentDoc>[]> {
  const docs = await linkComments()
    .find({ linkId })
    .sort({ _id: 1 })
    .toArray();
  return serializeMany(docs);
}

export async function getById(
  id: string,
): Promise<Serialized<LinkCommentDoc> | null> {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await linkComments().findOne({ _id: oid }));
}

export async function create(
  args: Omit<LinkCommentDoc, "_creationTime">,
): Promise<Serialized<LinkCommentDoc> | null> {
  const doc: LinkCommentDoc = {
    linkId: args.linkId,
    userId: args.userId,
    username: args.username,
    body: args.body,
    _creationTime: Date.now(),
    ...(args.parentId ? { parentId: args.parentId } : {}),
  };
  const result = await linkComments().insertOne(doc);
  return serialize(await linkComments().findOne({ _id: result.insertedId }));
}

/**
 * Deletes a comment and all of its descendant replies on the same link.
 * Returns the list of deleted comment IDs.
 */
export async function removeWithDescendants(
  linkId: string,
  commentId: string,
): Promise<string[]> {
  const all = await listByLink(linkId);
  const childrenByParent = new Map<string, string[]>();
  const exists = new Set<string>();

  for (const comment of all) {
    exists.add(comment._id);
    if (comment.parentId) {
      const siblings = childrenByParent.get(comment.parentId) ?? [];
      siblings.push(comment._id);
      childrenByParent.set(comment.parentId, siblings);
    }
  }

  if (!exists.has(commentId)) return [];

  const toDelete: string[] = [];
  const queue = [commentId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    toDelete.push(current);
    const children = childrenByParent.get(current);
    if (children) queue.push(...children);
  }

  const oids = toDelete
    .map(toId)
    .filter((id): id is NonNullable<typeof id> => Boolean(id));

  if (oids.length > 0) {
    await linkComments().deleteMany({ _id: { $in: oids }, linkId });
  }

  return toDelete;
}

export async function hasCommentByUser(userId: string): Promise<boolean> {
  if (!userId) return false;
  const doc = await linkComments().findOne({ userId }, { projection: { _id: 1 } });
  return Boolean(doc);
}

export async function removeByLinkId(linkId: string): Promise<void> {
  await linkComments().deleteMany({ linkId });
}
