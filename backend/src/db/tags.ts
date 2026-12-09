import { col, serialize, serializeMany, stripUndefined, toId, toIds } from "./mongo";
import type { TagDoc } from "./types";

const tags = () => col<TagDoc>("tags");

export async function create(args: {
  userId: string;
  name: string;
  color?: string;
}) {
  const existing = await tags().findOne({ userId: args.userId, name: args.name });
  if (existing) return serialize(existing);

  const result = await tags().insertOne({
    ...args,
    _creationTime: Date.now(),
  });
  return serialize(await tags().findOne({ _id: result.insertedId }));
}

export async function listByUser(userId: string) {
  return serializeMany(await tags().find({ userId }).toArray());
}

export async function getById(id: string) {
  const oid = toId(id);
  if (!oid) return null;
  return serialize(await tags().findOne({ _id: oid }));
}

export async function update(
  id: string,
  updates: Partial<Pick<TagDoc, "name" | "color">>,
) {
  const oid = toId(id);
  if (!oid) return null;
  const filtered = stripUndefined(updates);
  if (Object.keys(filtered).length > 0) {
    await tags().updateOne({ _id: oid }, { $set: filtered });
  }
  return serialize(await tags().findOne({ _id: oid }));
}

export async function remove(id: string, userId?: string) {
  const oid = toId(id);
  if (!oid) return;
  const docFilter = userId ? { userId, tagIds: id } : { tagIds: id };
  await Promise.all([
    tags().deleteOne({ _id: oid }),
    col("documents").updateMany(docFilter, { $pull: { tagIds: id } as never }),
  ]);
}

export async function resolveNames(
  userId: string,
  names: string[],
): Promise<string[]> {
  const tagIds: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    if (!trimmed) continue;

    let tag = await tags().findOne({ userId, name: trimmed });
    if (!tag) {
      const result = await tags().insertOne({
        userId,
        name: trimmed,
        _creationTime: Date.now(),
      });
      tag = await tags().findOne({ _id: result.insertedId });
    }
    if (tag) tagIds.push(tag._id.toString());
  }
  return tagIds;
}

export async function getByIds(ids: string[]) {
  const oids = toIds(ids);
  if (oids.length === 0) return [];
  return serializeMany(await tags().find({ _id: { $in: oids } }).toArray());
}

export async function findIdsByNames(
  userId: string,
  names: string[],
): Promise<string[]> {
  const trimmed = names.map((n) => n.trim()).filter(Boolean);
  if (trimmed.length === 0) return [];
  const docs = await tags()
    .find({ userId, name: { $in: trimmed } }, { projection: { _id: 1 } })
    .toArray();
  return docs.map((d) => d._id.toString());
}
