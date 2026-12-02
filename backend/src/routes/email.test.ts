import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import * as mongo from "../db/mongo";
import { emailRoutes } from "./email";

const app = new Hono().route("/email", emailRoutes);

const user = {
  _id: new ObjectId(),
  username: "reader",
  email: "reader@example.test",
  subscriptionStatus: "active",
};
const userId = user._id.toHexString();

const designTag = {
  _id: new ObjectId(),
  userId,
  name: "design",
  _creationTime: 1,
};
const techTag = {
  _id: new ObjectId(),
  userId,
  name: "tech",
  _creationTime: 2,
};
const unusedTag = {
  _id: new ObjectId(),
  userId,
  name: "unused",
  _creationTime: 3,
};

const techSender = {
  _id: new ObjectId(),
  userId,
  email: "news@tech.test",
  name: "Tech News",
  color: "#0066cc",
  tagIds: [techTag._id.toHexString()],
  _creationTime: 10,
};
const designSender = {
  _id: new ObjectId(),
  userId,
  email: "weekly@design.test",
  name: "Design Weekly",
  color: "#cc3300",
  tagIds: [designTag._id.toHexString()],
  _creationTime: 11,
};
const untaggedSender = {
  _id: new ObjectId(),
  userId,
  email: "misc@other.test",
  name: "Misc",
  color: "#333333",
  _creationTime: 12,
};

const techEmail = {
  _id: new ObjectId(),
  userId,
  senderId: techSender._id.toHexString(),
  fromEmail: techSender.email,
  fromName: techSender.name,
  to: "reader@inbox.holdmymail.app",
  subject: "Tech Roundup",
  textBody: "body",
  htmlBody: "<p>body</p>",
  date: "2026-12-01T10:00:00.000Z",
  messageId: "m-1",
  read: false,
  delivered: true,
  _creationTime: 100,
};
const designEmailByFrom = {
  _id: new ObjectId(),
  userId,
  fromEmail: designSender.email,
  fromName: designSender.name,
  to: "reader@inbox.holdmymail.app",
  subject: "Design Notes",
  textBody: "body",
  htmlBody: "<p>body</p>",
  date: "2026-12-01T11:00:00.000Z",
  messageId: "m-2",
  read: true,
  delivered: true,
  _creationTime: 200,
};
const untaggedEmail = {
  _id: new ObjectId(),
  userId,
  senderId: untaggedSender._id.toHexString(),
  fromEmail: untaggedSender.email,
  fromName: untaggedSender.name,
  to: "reader@inbox.holdmymail.app",
  subject: "Untagged Update",
  textBody: "body",
  htmlBody: "<p>body</p>",
  date: "2026-12-01T12:00:00.000Z",
  messageId: "m-3",
  read: false,
  delivered: true,
  _creationTime: 300,
};

const allTags = [designTag, techTag, unusedTag];
const allSenders: Array<{
  _id: ObjectId;
  userId: string;
  email: string;
  name: string;
  color: string;
  tagIds?: string[];
  _creationTime: number;
}> = [techSender, designSender, untaggedSender];
const allEmails: Array<{
  _id: ObjectId;
  userId: string;
  senderId?: string;
  fromEmail: string;
  fromName: string;
  to: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  date: string;
  messageId: string;
  read: boolean;
  delivered: boolean;
  _creationTime: number;
}> = [untaggedEmail, designEmailByFrom, techEmail];

function matchesIn<T>(value: T | T[] | undefined, list: T[]): boolean {
  if (Array.isArray(value)) {
    return value.some((v) => list.includes(v));
  }
  return value !== undefined && list.includes(value);
}

function makeCursor<T>(items: T[]) {
  let result = [...items];
  const cursor = {
    sort() {
      return cursor;
    },
    limit(n: number) {
      result = result.slice(0, n);
      return cursor;
    },
    async toArray() {
      return result;
    },
  };
  return cursor;
}

function mockCollections() {
  spyOn(mongo, "col").mockImplementation(((name: string) => {
    const collections = {
      users: { findOne: async () => user },
      tokens: {
        findOne: async ({ token }: { token: string }) =>
          token === "owner"
            ? {
                _id: new ObjectId(),
                userId,
                expiresAt: Date.now() + 60_000,
              }
            : null,
      },
      tags: {
        find: (filter: {
          userId?: string;
          name?: { $in: string[] };
          _id?: { $in: ObjectId[] };
        }) => {
          const matched = allTags.filter((t) => {
            if (filter.userId && t.userId !== filter.userId) return false;
            if (filter.name?.$in && !filter.name.$in.includes(t.name))
              return false;
            if (
              filter._id?.$in &&
              !filter._id.$in.some((oid) => oid.equals(t._id))
            )
              return false;
            return true;
          });
          return makeCursor(matched);
        },
      },
      senders: {
        distinct: async (_field: string, filter: { userId?: string }) => {
          const ids = new Set<string>();
          for (const s of allSenders) {
            if (filter.userId && s.userId !== filter.userId) continue;
            for (const id of s.tagIds ?? []) ids.add(id);
          }
          return [...ids];
        },
        find: (filter: {
          userId?: string;
          tagIds?: { $in: string[] };
          $or?: { _id?: { $in: ObjectId[] }; email?: { $in: string[] } }[];
        }) => {
          const matched = allSenders.filter((s) => {
            if (filter.userId && s.userId !== filter.userId) return false;
            if (filter.tagIds?.$in && !matchesIn(s.tagIds, filter.tagIds.$in))
              return false;
            if (filter.$or) {
              const ok = filter.$or.some((cond) => {
                if (
                  cond._id?.$in &&
                  cond._id.$in.some((oid) => oid.equals(s._id))
                )
                  return true;
                if (cond.email?.$in && cond.email.$in.includes(s.email))
                  return true;
                return false;
              });
              if (!ok) return false;
            }
            return true;
          });
          return makeCursor(matched);
        },
      },
      emails: {
        findOne: async ({ _id }: { _id: ObjectId }) =>
          allEmails.find((e) => e._id.equals(_id)) ?? null,
        find: (filter: {
          userId?: string;
          $or?: { senderId?: { $in: string[] }; fromEmail?: { $in: string[] } }[];
        }) => {
          const matched = allEmails.filter((e) => {
            if (filter.userId && e.userId !== filter.userId) return false;
            if (filter.$or) {
              const ok = filter.$or.some((cond) => {
                if (
                  cond.senderId?.$in &&
                  e.senderId &&
                  cond.senderId.$in.includes(e.senderId)
                )
                  return true;
                if (
                  cond.fromEmail?.$in &&
                  cond.fromEmail.$in.includes(e.fromEmail)
                )
                  return true;
                return false;
              });
              if (!ok) return false;
            }
            return true;
          });
          return makeCursor(matched);
        },
      },
    };
    if (!(name in collections)) {
      throw new Error(`Unexpected collection: ${name}`);
    }
    return collections[
      name as keyof typeof collections
    ] as unknown as ReturnType<typeof mongo.col>;
  }) as unknown as typeof mongo.col);
}

afterEach(() => mock.restore());

const authHeaders = { Authorization: "Bearer owner" };

test("GET /email/tags returns distinct sorted tags used across email sources", async () => {
  mockCollections();
  const res = await app.request("/email/tags", { headers: authHeaders });
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body).toEqual([
    { _id: designTag._id.toHexString(), name: "design" },
    { _id: techTag._id.toHexString(), name: "tech" },
  ]);
});

test("GET /email?limit=25&tag=tech filters emails by sender tag and hydrates tags", async () => {
  mockCollections();
  const res = await app.request("/email?limit=25&tag=tech", {
    headers: authHeaders,
  });
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.hasMore).toBe(false);
  expect(body.items).toHaveLength(1);
  expect(body.items[0].subject).toBe("Tech Roundup");
  expect(body.items[0].tags).toEqual([
    { _id: techTag._id.toHexString(), name: "tech" },
  ]);
});

test("GET /email?limit=25&tag=design&tag=tech matches emails by senderId or fromEmail", async () => {
  mockCollections();
  const res = await app.request("/email?limit=25&tag=design&tag=tech", {
    headers: authHeaders,
  });
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.items.map((e: { subject: string }) => e.subject)).toEqual([
    "Design Notes",
    "Tech Roundup",
  ]);
  expect(body.items[0].tags).toEqual([
    { _id: designTag._id.toHexString(), name: "design" },
  ]);
});

test("GET /email?limit=25&tag=nonexistent returns an empty paginated result", async () => {
  mockCollections();
  const res = await app.request("/email?limit=25&tag=nonexistent", {
    headers: authHeaders,
  });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ items: [], cursor: "", hasMore: false });
});

test("GET /email/:id includes hydrated sender tags", async () => {
  mockCollections();
  const res = await app.request(`/email/${techEmail._id.toHexString()}`, {
    headers: authHeaders,
  });
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.tags).toEqual([{ _id: techTag._id.toHexString(), name: "tech" }]);
  expect(res.headers.get("ETag")).toMatch(/^W\/"[a-f0-9]+-[01]-[01]-\d+-[a-f0-9]+"$/);
});

test("GET /email/:id handles non-ASCII / emoji tag names in ETag without crashing", async () => {
  const prevName = techTag.name;
  techTag.name = "🔥 tech-日本語";
  try {
    mockCollections();
    const res = await app.request(`/email/${techEmail._id.toHexString()}`, {
      headers: authHeaders,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tags[0].name).toBe("🔥 tech-日本語");
    expect(res.headers.get("ETag")).toMatch(/^W\/"[a-f0-9]+-[01]-[01]-\d+-[a-f0-9]+"$/);
  } finally {
    techTag.name = prevName;
  }
});
