import { afterEach, describe, expect, mock, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import type { LinkDoc, TagDoc, UserDoc } from "../db/types";
import { normalizeFollowTags, sameFollowTags } from "../db/users";
import { collectFollowedLinks } from "../jobs/deliverDueEmails";
import { createMockMongo } from "../test/mockMongo";
import { publicRoutes } from "./public";

const app = new Hono().route("/public", publicRoutes);

type StoredUser = UserDoc & { _id: ObjectId };
type StoredTag = TagDoc & { _id: ObjectId };
type StoredLink = LinkDoc & { _id: ObjectId };

function createInMemoryDb() {
  const tagStore: StoredTag[] = [];
  const linkStore: StoredLink[] = [];

  const owner: StoredUser = {
    _id: new ObjectId(),
    username: "alice",
    email: "alice@example.test",
    passwordHash: "hash",
    linksPublic: true,
    subscriptionStatus: "active",
    _creationTime: 1_000,
  };
  const viewer: StoredUser = {
    _id: new ObjectId(),
    username: "bob",
    email: "bob@example.test",
    passwordHash: "hash",
    linksPublic: false,
    subscriptionStatus: "active",
    followedFeeds: [],
    _creationTime: 1_000,
  };

  createMockMongo(
    {
      users: [owner, viewer] as unknown as Record<string, unknown>[],
      tags: tagStore as unknown as Record<string, unknown>[],
      links: linkStore as unknown as Record<string, unknown>[],
    },
    {
      tokens: {
        "bob-token": viewer._id.toHexString(),
        "alice-token": owner._id.toHexString(),
      },
    },
  );

  return { owner, viewer, tagStore, linkStore };
}

afterEach(() => mock.restore());

describe("follow tag normalization", () => {
  test("trims, deduplicates, and sorts tags deterministically", () => {
    expect(normalizeFollowTags([" tech ", "design", "tech", "", "  "])).toEqual(
      ["design", "tech"],
    );
    expect(sameFollowTags(["tech", "design"], ["design", "tech"])).toBe(true);
    expect(sameFollowTags(undefined, [])).toBe(true);
    expect(sameFollowTags(["tech"], [])).toBe(false);
  });
});

describe("filtered feed follow endpoints", () => {
  test("allows following, checking, and unfollowing specific filtered views independently", async () => {
    createInMemoryDb();
    const headers = { Authorization: "Bearer bob-token" };

    // Follow a single-tag filtered view
    const followTech = await app.request("/public/alice/follow?tag=tech", {
      method: "PUT",
      headers,
    });
    expect(followTech.status).toBe(200);
    expect(await followTech.json()).toEqual({
      following: true,
      followingAll: false,
      tags: ["tech"],
      followedViews: [["tech"]],
    });

    // Unfiltered feed is not followed, but lists the followed filtered view
    const statusAll = await app.request("/public/alice/follow", { headers });
    expect(await statusAll.json()).toEqual({
      following: false,
      followingAll: false,
      tags: [],
      followedViews: [["tech"]],
    });

    // Different tag view is not followed
    const statusDesign = await app.request("/public/alice/follow?tag=design", {
      headers,
    });
    expect(await statusDesign.json()).toEqual({
      following: false,
      followingAll: false,
      tags: ["design"],
      followedViews: [["tech"]],
    });

    // Follow a multi-tag filtered view (order-independent and idempotent)
    const followMulti = await app.request(
      "/public/alice/follow?tag=tech&tag=design",
      { method: "PUT", headers },
    );
    expect(await followMulti.json()).toEqual({
      following: true,
      followingAll: false,
      tags: ["design", "tech"],
      followedViews: [["design", "tech"], ["tech"]],
    });

    // Duplicate PUT with reversed tag order does not create duplicate entries
    const followMultiAgain = await app.request(
      "/public/alice/follow?tag=design&tag=tech",
      { method: "PUT", headers },
    );
    expect(await followMultiAgain.json()).toEqual({
      following: true,
      followingAll: false,
      tags: ["design", "tech"],
      followedViews: [["design", "tech"], ["tech"]],
    });

    // Follow via JSON body
    const followBody = await app.request("/public/alice/follow", {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ tags: ["recipes"] }),
    });
    expect(await followBody.json()).toEqual({
      following: true,
      followingAll: false,
      tags: ["recipes"],
      followedViews: [["design", "tech"], ["recipes"], ["tech"]],
    });

    // Follow the entire feed alongside filtered views
    const followAll = await app.request("/public/alice/follow", {
      method: "PUT",
      headers,
    });
    expect(await followAll.json()).toEqual({
      following: true,
      followingAll: true,
      tags: [],
      followedViews: [[], ["design", "tech"], ["recipes"], ["tech"]],
    });

    // Unfollow only ["tech"] — other views and full feed remain
    const unfollowTech = await app.request("/public/alice/follow?tag=tech", {
      method: "DELETE",
      headers,
    });
    expect(await unfollowTech.json()).toEqual({
      following: false,
      followingAll: true,
      tags: ["tech"],
      followedViews: [[], ["design", "tech"], ["recipes"]],
    });

    // Unfollow only the full feed — filtered views remain
    const unfollowAll = await app.request("/public/alice/follow", {
      method: "DELETE",
      headers,
    });
    expect(await unfollowAll.json()).toEqual({
      following: false,
      followingAll: false,
      tags: [],
      followedViews: [["design", "tech"], ["recipes"]],
    });
  });

  test("rejects following own filtered feed", async () => {
    createInMemoryDb();
    const res = await app.request("/public/alice/follow?tag=tech", {
      method: "PUT",
      headers: { Authorization: "Bearer alice-token" },
    });
    expect(res.status).toBe(400);
  });
});

describe("collectFollowedLinks digest delivery", () => {
  test("includes only visible links matching followed tag filter", async () => {
    const { owner, tagStore, linkStore } = createInMemoryDb();
    const ownerId = owner._id.toHexString();

    const techTag: StoredTag = {
      _id: new ObjectId(),
      userId: ownerId,
      name: "tech",
      _creationTime: 1_000,
    };
    const designTag: StoredTag = {
      _id: new ObjectId(),
      userId: ownerId,
      name: "design",
      _creationTime: 1_000,
    };
    const recipesTag: StoredTag = {
      _id: new ObjectId(),
      userId: ownerId,
      name: "recipes",
      _creationTime: 1_000,
    };
    tagStore.push(techTag, designTag, recipesTag);

    const techId = techTag._id.toHexString();
    const designId = designTag._id.toHexString();
    const recipesId = recipesTag._id.toHexString();

    linkStore.push(
      {
        _id: new ObjectId(),
        userId: ownerId,
        url: "https://example.test/tech-before-follow",
        title: "Old Tech",
        tagIds: [techId],
        _creationTime: 1_500,
      },
      {
        _id: new ObjectId(),
        userId: ownerId,
        url: "https://example.test/tech-match",
        title: "New Tech",
        tagIds: [techId],
        _creationTime: 2_500,
      },
      {
        _id: new ObjectId(),
        userId: ownerId,
        url: "https://example.test/tech-hidden",
        title: "Hidden Tech",
        tagIds: [techId],
        hidden: true,
        _creationTime: 2_600,
      },
      {
        _id: new ObjectId(),
        userId: ownerId,
        url: "https://example.test/both-tags",
        title: "Tech and Design",
        tagIds: [techId, designId],
        _creationTime: 2_700,
      },
      {
        _id: new ObjectId(),
        userId: ownerId,
        url: "https://example.test/recipes-only",
        title: "Pasta Recipe",
        tagIds: [recipesId],
        _creationTime: 2_800,
      },
    );

    // Single-tag filtered follow: only visible tech links created after followedAt
    const techOnly = await collectFollowedLinks(
      [{ userId: ownerId, tags: ["tech"], followedAt: 2_000 }],
      1_000,
      3_000,
    );
    expect(techOnly.map((l) => l.url)).toEqual([
      "https://example.test/both-tags",
      "https://example.test/tech-match",
    ]);

    // Multiple followed views of the same feed deduplicate overlapping links
    const multipleViews = await collectFollowedLinks(
      [
        { userId: ownerId, tags: ["tech"], followedAt: 2_000 },
        { userId: ownerId, tags: ["design"], followedAt: 2_000 },
      ],
      1_000,
      3_000,
    );
    expect(multipleViews.map((l) => l.url)).toEqual([
      "https://example.test/both-tags",
      "https://example.test/tech-match",
    ]);

    // Nonexistent tag filter yields no links (does not fall back to entire feed)
    const missingTag = await collectFollowedLinks(
      [{ userId: ownerId, tags: ["nonexistent"], followedAt: 2_000 }],
      1_000,
      3_000,
    );
    expect(missingTag).toEqual([]);

    // Unfiltered follow still includes all visible links
    const allLinks = await collectFollowedLinks(
      [{ userId: ownerId, followedAt: 2_000 }],
      1_000,
      3_000,
    );
    expect(allLinks.map((l) => l.url)).toEqual([
      "https://example.test/recipes-only",
      "https://example.test/both-tags",
      "https://example.test/tech-match",
    ]);
  });

  test("includes private links created earlier once they are published for the first time", async () => {
    const { owner, linkStore } = createInMemoryDb();
    const ownerId = owner._id.toHexString();
    const oneMonth = 30 * 24 * 60 * 60 * 1000;
    const createdAt = 1_000;
    const followedAt = createdAt + 10 * 24 * 60 * 60 * 1000;
    const lastDigestAt = createdAt + 25 * 24 * 60 * 60 * 1000;
    const publishedAt = createdAt + oneMonth;
    const sentAt = publishedAt + 1_000;

    linkStore.push(
      {
        _id: new ObjectId(),
        userId: ownerId,
        url: "https://example.test/published-later",
        title: "Published A Month Later",
        hidden: false,
        publishedAt,
        _creationTime: createdAt,
      },
      {
        _id: new ObjectId(),
        userId: ownerId,
        url: "https://example.test/still-private",
        title: "Still Private",
        hidden: true,
        _creationTime: sentAt - 500,
      },
      {
        _id: new ObjectId(),
        userId: ownerId,
        url: "https://example.test/published-earlier",
        title: "Already Published Before Last Digest",
        hidden: false,
        publishedAt: lastDigestAt - 1_000,
        _creationTime: createdAt,
      },
    );

    const results = await collectFollowedLinks(
      [{ userId: ownerId, followedAt }],
      lastDigestAt,
      sentAt,
    );

    expect(results.map((l) => ({ url: l.url, createdAt: l.createdAt }))).toEqual([
      {
        url: "https://example.test/published-later",
        createdAt: publishedAt,
      },
    ]);
  });
});
