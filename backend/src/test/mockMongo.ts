import { spyOn } from "bun:test";
import { ObjectId } from "mongodb";
import * as mongo from "../db/mongo";

type Doc = Record<string, unknown>;

function equalsValue(a: unknown, b: unknown): boolean {
  if (a instanceof ObjectId && b instanceof ObjectId) {
    return a.equals(b);
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => equalsValue(v, b[i]));
  }
  return a === b;
}

function compareValues(a: unknown, b: unknown): number {
  if (a instanceof ObjectId && b instanceof ObjectId) {
    return a.toHexString().localeCompare(b.toHexString());
  }
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (typeof a === "string" && typeof b === "string") {
    return a.localeCompare(b);
  }
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  return String(a).localeCompare(String(b));
}

function isPlainOperatorObject(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    value instanceof ObjectId ||
    value instanceof RegExp ||
    value instanceof Date
  ) {
    return false;
  }
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((k) => k.startsWith("$"));
}

function matchesFieldCondition(val: unknown, cond: unknown): boolean {
  if (cond instanceof RegExp) {
    if (Array.isArray(val)) return val.some((v) => typeof v === "string" && cond.test(v));
    return typeof val === "string" && cond.test(val);
  }

  if (isPlainOperatorObject(cond)) {
    for (const [op, arg] of Object.entries(cond)) {
      switch (op) {
        case "$regex": {
          const rx =
            arg instanceof RegExp
              ? arg
              : new RegExp(String(arg), (cond.$options as string) ?? "");
          if (Array.isArray(val)) {
            if (!val.some((v) => typeof v === "string" && rx.test(v))) return false;
          } else if (typeof val !== "string" || !rx.test(val)) {
            return false;
          }
          break;
        }
        case "$options":
          break;
        case "$in": {
          const list = arg as unknown[];
          if (Array.isArray(val)) {
            if (!val.some((v) => list.some((item) => equalsValue(v, item)))) {
              return false;
            }
          } else if (!list.some((item) => equalsValue(val, item))) {
            return false;
          }
          break;
        }
        case "$nin": {
          const list = arg as unknown[];
          if (Array.isArray(val)) {
            if (val.some((v) => list.some((item) => equalsValue(v, item)))) {
              return false;
            }
          } else if (list.some((item) => equalsValue(val, item))) {
            return false;
          }
          break;
        }
        case "$ne":
          if (equalsValue(val, arg)) return false;
          break;
        case "$gt":
          if (val === undefined || val === null || compareValues(val, arg) <= 0) {
            return false;
          }
          break;
        case "$gte":
          if (val === undefined || val === null || compareValues(val, arg) < 0) {
            return false;
          }
          break;
        case "$lt":
          if (val === undefined || val === null || compareValues(val, arg) >= 0) {
            return false;
          }
          break;
        case "$lte":
          if (val === undefined || val === null || compareValues(val, arg) > 0) {
            return false;
          }
          break;
        case "$exists":
          if (Boolean(arg) !== (val !== undefined)) return false;
          break;
        case "$size":
          if (!Array.isArray(val) || val.length !== arg) return false;
          break;
        case "$elemMatch":
          if (
            !Array.isArray(val) ||
            !val.some(
              (item) =>
                Boolean(item) &&
                typeof item === "object" &&
                matchesFilter(item as Doc, arg as Doc),
            )
          ) {
            return false;
          }
          break;
        case "$not":
          if (matchesFieldCondition(val, arg)) return false;
          break;
        default:
          throw new Error(`Unsupported mock Mongo operator: ${op}`);
      }
    }
    return true;
  }

  return equalsValue(val, cond);
}

export function matchesFilter(doc: Doc, filter: Doc = {}): boolean {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === "$and") {
      if (!(cond as Doc[]).every((clause) => matchesFilter(doc, clause))) {
        return false;
      }
      continue;
    }
    if (key === "$or") {
      if (!(cond as Doc[]).some((clause) => matchesFilter(doc, clause))) {
        return false;
      }
      continue;
    }
    if (!matchesFieldCondition(doc[key], cond)) {
      return false;
    }
  }
  return true;
}

export function applyProjection<T extends Doc>(
  doc: T,
  projection?: Record<string, 0 | 1>,
): T {
  if (!projection || Object.keys(projection).length === 0) {
    return { ...doc };
  }
  const hasInclusions = Object.entries(projection).some(
    ([key, value]) => key !== "_id" && value === 1,
  );
  if (hasInclusions) {
    const out: Doc = {};
    if (projection._id !== 0 && "_id" in doc) {
      out._id = doc._id;
    }
    for (const [key, value] of Object.entries(projection)) {
      if (value === 1 && key in doc) {
        out[key] = doc[key];
      }
    }
    return out as T;
  }

  const out: Doc = { ...doc };
  for (const [key, value] of Object.entries(projection)) {
    if (value === 0) delete out[key];
  }
  return out as T;
}

function applyUpdate(doc: Doc, update: Doc | Doc[]): void {
  if (Array.isArray(update)) {
    for (const stage of update) {
      if (stage.$set && typeof stage.$set === "object") {
        for (const [key, expr] of Object.entries(stage.$set as Doc)) {
          if (
            expr &&
            typeof expr === "object" &&
            "$ifNull" in (expr as Doc) &&
            Array.isArray((expr as Doc).$ifNull)
          ) {
            const [ref, fallback] = (expr as { $ifNull: [unknown, unknown] }).$ifNull;
            const current =
              typeof ref === "string" && ref.startsWith("$")
                ? doc[ref.slice(1)]
                : ref;
            doc[key] = current ?? fallback;
          } else {
            doc[key] = expr;
          }
        }
      }
    }
    return;
  }

  if (update.$set && typeof update.$set === "object") {
    Object.assign(doc, update.$set);
  }
  if (update.$unset && typeof update.$unset === "object") {
    for (const key of Object.keys(update.$unset as Doc)) {
      delete doc[key];
    }
  }
  if (update.$inc && typeof update.$inc === "object") {
    for (const [key, amount] of Object.entries(update.$inc as Record<string, number>)) {
      doc[key] = (typeof doc[key] === "number" ? (doc[key] as number) : 0) + amount;
    }
  }
  if (update.$push && typeof update.$push === "object") {
    for (const [key, value] of Object.entries(update.$push as Doc)) {
      const existing = Array.isArray(doc[key]) ? (doc[key] as unknown[]) : [];
      doc[key] = [...existing, value];
    }
  }
  if (update.$pull && typeof update.$pull === "object") {
    for (const [key, cond] of Object.entries(update.$pull as Doc)) {
      if (!Array.isArray(doc[key])) continue;
      doc[key] = (doc[key] as unknown[]).filter((item) => {
        if (cond && typeof cond === "object" && item && typeof item === "object") {
          return !matchesFilter(item as Doc, cond as Doc);
        }
        return !equalsValue(item, cond);
      });
    }
  }
}

function sortDocs<T extends Doc>(docs: T[], spec: Record<string, 1 | -1>): T[] {
  const entries = Object.entries(spec);
  if (entries.length === 0) return docs;
  return [...docs].sort((a, b) => {
    for (const [field, dir] of entries) {
      const cmp = compareValues(a[field], b[field]);
      if (cmp !== 0) return dir < 0 ? -cmp : cmp;
    }
    return 0;
  });
}

export function makeMockCollection<T extends Doc>(items: T[]) {
  return {
    find: (
      filter: Doc = {},
      opts?: { projection?: Record<string, 0 | 1> },
    ) => {
      let matched = items.filter((item) => matchesFilter(item, filter));
      let limitCount: number | null = null;
      const cursor = {
        sort(spec: Record<string, 1 | -1> = {}) {
          matched = sortDocs(matched, spec);
          return cursor;
        },
        limit(n: number) {
          limitCount = n;
          return cursor;
        },
        async toArray() {
          const sliced = limitCount === null ? matched : matched.slice(0, limitCount);
          return sliced.map((item) => applyProjection(item, opts?.projection));
        },
        async next() {
          const first = matched[0];
          return first ? applyProjection(first, opts?.projection) : null;
        },
      };
      return cursor;
    },
    findOne: async (
      filter: Doc = {},
      opts?: { projection?: Record<string, 0 | 1>; sort?: Record<string, 1 | -1> },
    ) => {
      let matched = items.filter((item) => matchesFilter(item, filter));
      if (opts?.sort) matched = sortDocs(matched, opts.sort);
      const found = matched[0];
      return found ? applyProjection(found, opts?.projection) : null;
    },
    countDocuments: async (filter: Doc = {}) =>
      items.filter((item) => matchesFilter(item, filter)).length,
    distinct: async (field: string, filter: Doc = {}) => {
      const seen = new Set<unknown>();
      for (const item of items) {
        if (!matchesFilter(item, filter)) continue;
        const val = item[field];
        if (Array.isArray(val)) {
          for (const entry of val) seen.add(entry);
        } else if (val !== undefined) {
          seen.add(val);
        }
      }
      return [...seen];
    },
    insertOne: async (doc: Doc) => {
      const insertedId =
        doc._id instanceof ObjectId ? doc._id : new ObjectId();
      items.push({ ...doc, _id: insertedId } as unknown as T);
      return { insertedId };
    },
    updateOne: async (filter: Doc, update: Doc | Doc[]) => {
      const found = items.find((item) => matchesFilter(item, filter));
      if (!found) return { matchedCount: 0, modifiedCount: 0 };
      applyUpdate(found, update);
      return { matchedCount: 1, modifiedCount: 1 };
    },
    updateMany: async (filter: Doc, update: Doc | Doc[]) => {
      let matchedCount = 0;
      for (const item of items) {
        if (!matchesFilter(item, filter)) continue;
        applyUpdate(item, update);
        matchedCount++;
      }
      return { matchedCount, modifiedCount: matchedCount };
    },
    findOneAndUpdate: async (
      filter: Doc,
      update: Doc | Doc[],
      opts?: {
        returnDocument?: "before" | "after";
        projection?: Record<string, 0 | 1>;
      },
    ) => {
      const found = items.find((item) => matchesFilter(item, filter));
      if (!found) return null;
      const before = { ...found };
      applyUpdate(found, update);
      const target = opts?.returnDocument === "before" ? before : found;
      return applyProjection(target, opts?.projection);
    },
    deleteOne: async (filter: Doc) => {
      const idx = items.findIndex((item) => matchesFilter(item, filter));
      if (idx < 0) return { deletedCount: 0 };
      items.splice(idx, 1);
      return { deletedCount: 1 };
    },
    deleteMany: async (filter: Doc) => {
      let deletedCount = 0;
      for (let i = items.length - 1; i >= 0; i--) {
        if (matchesFilter(items[i], filter)) {
          items.splice(i, 1);
          deletedCount++;
        }
      }
      return { deletedCount };
    },
  };
}

export type TokenSeed =
  | string
  | { userId: string; expiresAt?: number; credentialVersion?: number };

export function seedTokenDocs(
  tokens: Record<string, TokenSeed>,
): Array<Doc & { _id: ObjectId }> {
  return Object.entries(tokens).map(([token, value]) => {
    const info = typeof value === "string" ? { userId: value } : value;
    return {
      _id: new ObjectId(),
      token,
      userId: info.userId,
      expiresAt: info.expiresAt ?? Date.now() + 60_000,
      ...(info.credentialVersion !== undefined
        ? { credentialVersion: info.credentialVersion }
        : {}),
      _creationTime: Date.now(),
    };
  });
}

export function createMockMongo<
  TStores extends Record<string, Array<Doc>>,
>(
  stores: TStores,
  options?: {
    tokens?: Record<string, TokenSeed>;
  },
) {
  const allStores: Record<string, Array<Doc>> = { ...stores };
  if (options?.tokens && !("tokens" in allStores)) {
    allStores.tokens = seedTokenDocs(options.tokens);
  }

  const collections: Record<string, ReturnType<typeof makeMockCollection>> = {};
  for (const [name, docs] of Object.entries(allStores)) {
    collections[name] = makeMockCollection(docs);
  }

  const spy = spyOn(mongo, "col").mockImplementation(((name: string) => {
    if (!(name in collections)) {
      throw new Error(`Unexpected collection: ${name}`);
    }
    return collections[name] as unknown as ReturnType<typeof mongo.col>;
  }) as unknown as typeof mongo.col);

  return { spy, stores: allStores as TStores, collections };
}
