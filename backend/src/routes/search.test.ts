import { afterEach, describe, expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import { buildEmailSnippet, tokenizeQuery } from "../db/search";
import { createMockMongo } from "../test/mockMongo";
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

function mockCollections() {
  createMockMongo(
    {
      users: [owner],
      tags: allTags,
      senders: allSenders,
      links: allLinks,
      emails: allEmails,
      documents: [],
    },
    {
      tokens: { owner: ownerId },
    },
  );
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
      documents: [],
      counts: { links: 0, emails: 0, sources: 0, documents: 0 },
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
    expect(body.counts).toEqual({ links: 1, emails: 1, sources: 1, documents: 0 });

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

  test("returns fallback JPEG screenshot for links without ogImage and omits it when ogImage is present", async () => {
    const validShot = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    createMockMongo(
      {
        users: [{ ...owner }],
        tags: [],
        links: [
          {
            _id: new ObjectId(),
            userId: ownerId,
            url: "https://shot-only.example/article",
            title: "Screenshot Fallback Article",
            screenshot: validShot,
            _creationTime: 400,
          },
          {
            _id: new ObjectId(),
            userId: ownerId,
            url: "https://has-og.example/article",
            title: "Featured Image Fallback Article",
            ogImage: "https://has-og.example/featured.jpg",
            screenshot: validShot,
            _creationTime: 500,
          },
        ],
        emails: [],
        senders: [],
        documents: [],
      },
      { tokens: { owner: ownerId } },
    );

    const res = await app.request("/search?q=Fallback&type=links", {
      headers: { Authorization: "Bearer owner" },
    });
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.links).toHaveLength(2);
    type SearchLinkItem = { url: string; ogImage?: string; screenshot?: string };
    const byUrl = new Map<string, SearchLinkItem>(
      (body.links as SearchLinkItem[]).map((l) => [l.url, l]),
    );
    expect(byUrl.get("https://shot-only.example/article")?.screenshot).toBe(validShot);
    expect(byUrl.get("https://has-og.example/article")?.ogImage).toBe("https://has-og.example/featured.jpg");
    expect(byUrl.get("https://has-og.example/article")?.screenshot).toBeUndefined();
  });
});
