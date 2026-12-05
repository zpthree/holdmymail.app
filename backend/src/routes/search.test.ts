import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import * as mongo from "../db/mongo";
import { buildEmailSnippet, tokenizeQuery } from "../db/search";
import { searchRoutes } from "./search";

const app = new Hono().route("/search", searchRoutes);

const owner = {
  _id: new ObjectId(),
  username: "reader",
  email: "reader@example.test",
  subscriptionStatus: "active",
};
const ownerId = owner._id.toHexString();
const otherUserId = new ObjectId().toHexString();

const designTag = {
  _id: new ObjectId(),
  userId: ownerId,
  name: "design",
  color: "#ff00aa",
  _creationTime: 1,
};
const rustTag = {
  _id: new ObjectId(),
  userId: ownerId,
  name: "rust",
  color: "#dd5500",
  _creationTime: 2,
};

const designSender = {
  _id: new ObjectId(),
  userId: ownerId,
  email: "weekly@design.test",
  name: "Design Dispatch",
  color: "#cc3300",
  tagIds: [designTag._id.toHexString()],
  faviconCache: { url: "https://design.test/favicon.ico", image: "secret-blob", timestamp: 1 },
  _creationTime: 10,
};
const systemsSender = {
  _id: new ObjectId(),
  userId: ownerId,
  email: "notes@systems.test",
  name: "Systems Weekly",
  color: "#0066cc",
  tagIds: [rustTag._id.toHexString()],
  _creationTime: 11,
};
const otherUserSender = {
  _id: new ObjectId(),
  userId: otherUserId,
  email: "weekly@design.test",
  name: "Design Other User",
  color: "#000000",
  _creationTime: 12,
};

const linkOne = {
  _id: new ObjectId(),
  userId: ownerId,
  url: "https://typography.example/grid-systems",
  title: "Grid Systems in Editorial Design",
  description: "A deep dive into Swiss grids and typography.",
  ogSiteName: "Typography Journal",
  tagIds: [designTag._id.toHexString()],
  screenshot: "data:image/png;base64,HUGE",
  privateShareKey: "secret-share-key",
  _creationTime: 100,
};
const linkTwo = {
  _id: new ObjectId(),
  userId: ownerId,
  url: "https://rust-lang.example/c++-interop",
  title: "C++ and Rust Interop Guide",
  description: "Bridging native libraries safely.",
  tagIds: [rustTag._id.toHexString()],
  _creationTime: 200,
};
const otherUserLink = {
  _id: new ObjectId(),
  userId: otherUserId,
  url: "https://secret.example/design",
  title: "Private Other User Design Link",
  _creationTime: 300,
};

const emailOne = {
  _id: new ObjectId(),
  userId: ownerId,
  senderId: designSender._id.toHexString(),
  fromEmail: designSender.email,
  fromName: designSender.name,
  to: "reader@inbox.holdmymail.app",
  subject: "Issue 42: Editorial Typography",
  textBody:
    "Welcome to this week's issue. Today we explore modular grids, Swiss typography, and clean hierarchy in modern web apps.",
  htmlBody:
    '<p>Welcome to this week\'s issue.</p><img src="https://design.test/hero.jpg" width="600" height="400" alt="Grid specimen" />',
  date: "2026-12-01T10:00:00.000Z",
  messageId: "m-1",
  read: false,
  delivered: true,
  _creationTime: 1000,
};
const emailTwo = {
  _id: new ObjectId(),
  userId: ownerId,
  senderId: systemsSender._id.toHexString(),
  fromEmail: systemsSender.email,
  fromName: systemsSender.name,
  to: "reader@inbox.holdmymail.app",
  subject: "Memory Safety Roundup",
  textBody: "Comparing borrow checkers and C++ smart pointers in production.",
  htmlBody: "<p>Borrow checkers</p>",
  date: "2026-12-02T10:00:00.000Z",
  messageId: "m-2",
  read: true,
  delivered: true,
  _creationTime: 2000,
};
const otherUserEmail = {
  _id: new ObjectId(),
  userId: otherUserId,
  fromEmail: "other@design.test",
  fromName: "Other",
  to: "other@inbox.holdmymail.app",
  subject: "Design Secret",
  textBody: "Other user's typography notes",
  htmlBody: "<p>Secret</p>",
  date: "2026-12-03T10:00:00.000Z",
  messageId: "m-3",
  read: false,
  delivered: true,
  _creationTime: 3000,
};

const allTags = [designTag, rustTag];
const allSenders = [designSender, systemsSender, otherUserSender];
const allLinks = [linkTwo, linkOne, otherUserLink];
const allEmails = [emailTwo, emailOne, otherUserEmail];

function matchesFilter(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === "$and") {
      const clauses = cond as Record<string, unknown>[];
      if (!clauses.every((c) => matchesFilter(doc, c))) return false;
      continue;
    }
    if (key === "$or") {
      const clauses = cond as Record<string, unknown>[];
      if (!clauses.some((c) => matchesFilter(doc, c))) return false;
      continue;
    }

    const val = doc[key];
    if (cond && typeof cond === "object" && !Array.isArray(cond) && !(cond instanceof ObjectId)) {
      const ops = cond as Record<string, unknown>;
      if ("$regex" in ops) {
        if (typeof val !== "string") return false;
        const rx = new RegExp(ops.$regex as string, (ops.$options as string) ?? "");
        if (!rx.test(val)) return false;
        continue;
      }
      if ("$in" in ops) {
        const list = ops.$in as unknown[];
        if (Array.isArray(val)) {
          if (!val.some((v) => list.some((item) => (item instanceof ObjectId && v instanceof ObjectId ? item.equals(v) : item === v)))) {
            return false;
          }
        } else {
          if (!list.some((item) => (item instanceof ObjectId && val instanceof ObjectId ? item.equals(val) : item === val))) {
            return false;
          }
        }
        continue;
      }
    }

    if (cond instanceof ObjectId && val instanceof ObjectId) {
      if (!cond.equals(val)) return false;
    } else if (val !== cond) {
      return false;
    }
  }
  return true;
}

function applyProjection<T extends Record<string, unknown>>(
  doc: T,
  projection?: Record<string, 0 | 1>,
): T {
  if (!projection) return { ...doc };
  const out = { ...doc };
  for (const [k, v] of Object.entries(projection)) {
    if (v === 0) delete out[k];
  }
  return out;
}

function makeCollection<T extends Record<string, unknown>>(items: T[]) {
  return {
    find: (
      filter: Record<string, unknown> = {},
      opts?: { projection?: Record<string, 0 | 1> },
    ) => {
      let matched = items
        .filter((item) => matchesFilter(item, filter))
        .map((item) => applyProjection(item, opts?.projection));
      const cursor = {
        sort() {
          return cursor;
        },
        limit(n: number) {
          matched = matched.slice(0, n);
          return cursor;
        },
        async toArray() {
          return matched;
        },
      };
      return cursor;
    },
    countDocuments: async (filter: Record<string, unknown> = {}) =>
      items.filter((item) => matchesFilter(item, filter)).length,
  };
}

function mockCollections() {
  spyOn(mongo, "col").mockImplementation(((name: string) => {
    const collections = {
      users: { findOne: async () => owner },
      tokens: {
        findOne: async ({ token }: { token: string }) =>
          token === "owner"
            ? { _id: new ObjectId(), userId: ownerId, expiresAt: Date.now() + 60_000 }
            : null,
      },
      tags: makeCollection(allTags),
      senders: makeCollection(allSenders),
      links: makeCollection(allLinks),
      emails: makeCollection(allEmails),
    };
    return collections[name as keyof typeof collections];
  }) as unknown as typeof mongo.col);
}

afterEach(() => {
  mock.restore();
});

describe("search helpers", () => {
  test("tokenizeQuery splits whitespace, deduplicates case-insensitively, and caps tokens", () => {
    expect(tokenizeQuery("  React   hooks react  ")).toEqual(["React", "hooks"]);
    expect(tokenizeQuery("   ")).toEqual([]);
    expect(tokenizeQuery("a b c d e f g h i j").length).toBe(8);
  });

  test("buildEmailSnippet centers around first matching token and adds ellipses", () => {
    const body =
      "A".repeat(120) + " Swiss typography rocks " + "B".repeat(120);
    const snippet = buildEmailSnippet(body, ["typography"], 80);
    expect(snippet).toBeDefined();
    expect(snippet!).toContain("typography");
    expect(snippet!.startsWith("…")).toBe(true);
    expect(snippet!.endsWith("…")).toBe(true);
  });
});

describe("GET /search", () => {
  test("requires authentication", async () => {
    mockCollections();
    const res = await app.request("/search?q=design");
    expect(res.status).toBe(401);
  });

  test("returns empty results for blank query", async () => {
    mockCollections();
    const res = await app.request("/search?q=%20%20", {
      headers: { Authorization: "Bearer owner" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      query: "",
      links: [],
      emails: [],
      sources: [],
      counts: { links: 0, emails: 0, sources: 0 },
    });
  });

  test("returns matching links, emails, and sources scoped to the current user", async () => {
    mockCollections();
    const res = await app.request("/search?q=design", {
      headers: { Authorization: "Bearer owner" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.query).toBe("design");
    expect(body.counts).toEqual({ links: 1, emails: 1, sources: 1 });

    expect(body.links).toHaveLength(1);
    expect(body.links[0]._id).toBe(linkOne._id.toHexString());
    expect(body.links[0].screenshot).toBeUndefined();
    expect(body.links[0].privateShareKey).toBeUndefined();
    expect(body.links[0].tags).toEqual([
      { _id: designTag._id.toHexString(), name: "design", color: "#ff00aa" },
    ]);

    expect(body.emails).toHaveLength(1);
    expect(body.emails[0]._id).toBe(emailOne._id.toHexString());
    expect(body.emails[0].htmlBody).toBeUndefined();
    expect(body.emails[0].textBody).toBeUndefined();
    expect(body.emails[0].snippet).toContain("modular grids");
    expect(body.emails[0].previewImage).toBe("https://design.test/hero.jpg");
    expect(body.emails[0].source?.name).toBe("Design Dispatch");
    expect(body.emails[0].tags).toEqual([
      { _id: designTag._id.toHexString(), name: "design", color: "#ff00aa" },
    ]);

    expect(body.sources).toHaveLength(1);
    expect(body.sources[0]._id).toBe(designSender._id.toHexString());
    expect(body.sources[0].faviconCache).toBeUndefined();
    expect(body.sources[0].tags).toEqual([
      { _id: designTag._id.toHexString(), name: "design", color: "#ff00aa" },
    ]);
  });

  test("supports multi-token queries across fields", async () => {
    mockCollections();
    const res = await app.request("/search?q=swiss+typography", {
      headers: { Authorization: "Bearer owner" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.links.map((l: { _id: string }) => l._id)).toEqual([
      linkOne._id.toHexString(),
    ]);
    expect(body.emails.map((e: { _id: string }) => e._id)).toEqual([
      emailOne._id.toHexString(),
    ]);
    expect(body.sources).toEqual([]);
  });

  test("supports searching by #tag across links, emails, and sources", async () => {
    mockCollections();
    const res = await app.request("/search?q=%23rust", {
      headers: { Authorization: "Bearer owner" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.links.map((l: { _id: string }) => l._id)).toEqual([
      linkTwo._id.toHexString(),
    ]);
    expect(body.emails.map((e: { _id: string }) => e._id)).toEqual([
      emailTwo._id.toHexString(),
    ]);
    expect(body.sources.map((s: { _id: string }) => s._id)).toEqual([
      systemsSender._id.toHexString(),
    ]);
  });

  test("escapes regex metacharacters safely", async () => {
    mockCollections();
    const res = await app.request("/search?q=C%2B%2B", {
      headers: { Authorization: "Bearer owner" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.links.map((l: { _id: string }) => l._id)).toEqual([
      linkTwo._id.toHexString(),
    ]);
    expect(body.emails.map((e: { _id: string }) => e._id)).toEqual([
      emailTwo._id.toHexString(),
    ]);
    expect(body.sources).toEqual([]);
  });

  test("filters by type parameter and respects limit while preserving total count", async () => {
    mockCollections();
    const res = await app.request("/search?q=e&type=links&limit=1", {
      headers: { Authorization: "Bearer owner" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.links).toHaveLength(1);
    expect(body.counts.links).toBe(2);
    expect(body.emails).toEqual([]);
    expect(body.sources).toEqual([]);
    expect(body.counts.emails).toBe(0);
    expect(body.counts.sources).toBe(0);
  });
});
