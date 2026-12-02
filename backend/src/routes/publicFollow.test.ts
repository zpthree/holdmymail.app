import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import * as mongo from "../db/mongo";
import type { FollowedFeed, LinkDoc, TagDoc, UserDoc } from "../db/types";
import { normalizeFollowTags, sameFollowTags } from "../db/users";
import { collectFollowedLinks } from "../jobs/deliverDueEmails";
import { publicRoutes } from "./public";

const app = new Hono().route("/public", publicRoutes);

type StoredUser = UserDoc & { _id: ObjectId };
type StoredTag = TagDoc & { _id: ObjectId };
type StoredLink = LinkDoc & { _id: ObjectId };

function matchesFollowCondition(
  entry: FollowedFeed,
  cond: {
    userId?: string;
    tags?: string[];
    $or?: Array<{ tags?: { $exists?: boolean; $size?: number } }>;
  },
): boolean {
  if (cond.userId !== undefined && entry.userId !== cond.userId) return false;
  if (cond.tags !== undefined) {
    if (
      !Array.isArray(entry.tags) ||
      entry.tags.length !== cond.tags.length ||
      !entry.tags.every((t, i) => t === cond.tags![i])
    ) {
      return false;
    }
  }
  if (cond.$or) {
    const matchedOr = cond.$or.some((branch) => {
      if (branch.tags?.$exists === false) return entry.tags === undefined;
      if (branch.tags?.$size === 0) {
        return Array.isArray(entry.tags) && entry.tags.length === 0;
      }
      return false;
    });
    if (!matchedOr) return false;
  }
  return true;
}

function createInMemoryDb() {
  const userStore = new Map<string, StoredUser>();
  const tagStore: StoredTag[] = [];
  const linkStore: StoredLink[] = [];
  const tokenStore = new Map<string, { userId: string; expiresAt: number }>();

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
  userStore.set(owner._id.toHexString(), owner);
  userStore.set(viewer._id.toHexString(), viewer);

  tokenStore.set("bob-token", {
    userId: viewer._id.toHexString(),
    expiresAt: Date.now() + 60_000,
  });
  tokenStore.set("alice-token", {
    userId: owner._id.toHexString(),
    expiresAt: Date.now() + 60_000,
  });

  spyOn(mongo, "col").mockImplementation(((name: string) => {
    if (name === "users") {
      return {
        findOne: async (filter: { _id?: ObjectId; username?: string }) => {
          if (filter._id) {
            return userStore.get(filter._id.toHexString()) ?? null;
          }
          if (filter.username) {
            return (
              [...userStore.values()].find(
                (u) => u.username === filter.username,
              ) ?? null
            );
          }
          return null;
        },
        updateOne: async (
          filter: {
            _id: ObjectId;
            followedFeeds?: {
              $not?: {
                $elemMatch: Parameters<typeof matchesFollowCondition>[1];
              };
            };
          },
          update: {
            $push?: { followedFeeds: FollowedFeed };
            $pull?: {
              followedFeeds: Parameters<typeof matchesFollowCondition>[1];
            };
          },
        ) => {
          const doc = userStore.get(filter._id.toHexString());
          if (!doc) return { matchedCount: 0, modifiedCount: 0 };
          const list = doc.followedFeeds ?? [];

          if (filter.followedFeeds?.$not?.$elemMatch) {
            const exists = list.some((entry) =>
              matchesFollowCondition(
                entry,
                filter.followedFeeds!.$not!.$elemMatch,
              ),
            );
            if (exists) return { matchedCount: 0, modifiedCount: 0 };
          }

          if (update.$push?.followedFeeds) {
            doc.followedFeeds = [...list, update.$push.followedFeeds];
            return { matchedCount: 1, modifiedCount: 1 };
          }

          if (update.$pull?.followedFeeds) {
            const cond = update.$pull.followedFeeds;
            doc.followedFeeds = list.filter(
              (entry) => !matchesFollowCondition(entry, cond),
            );
            return { matchedCount: 1, modifiedCount: 1 };
          }

          return { matchedCount: 1, modifiedCount: 0 };
        },
      } as unknown as ReturnType<typeof mongo.col>;
    }

    if (name === "tokens") {
      return {
        findOne: async ({ token }: { token: string }) => {
          const found = tokenStore.get(token);
          return found ? { _id: new ObjectId(), token, ...found } : null;
        },
      } as unknown as ReturnType<typeof mongo.col>;
    }

    if (name === "tags") {
      return {
        find: (filter: { userId?: string; name?: { $in: string[] } }) => ({
          toArray: async () =>
            tagStore.filter(
              (t) =>
                (!filter.userId || t.userId === filter.userId) &&
                (!filter.name?.$in || filter.name.$in.includes(t.name)),
            ),
        }),
      } as unknown as ReturnType<typeof mongo.col>;
    }

    if (name === "links") {
      type TimeRange = { $gt?: number; $lte?: number };
      type DateBranch = {
        publishedAt?: TimeRange | { $exists: boolean };
        _creationTime?: TimeRange;
      };
      const matchesRange = (value: number | undefined, range?: TimeRange) => {
        if (!range) return true;
        if (value === undefined) return false;
        if (range.$gt !== undefined && !(value > range.$gt)) return false;
        if (range.$lte !== undefined && !(value <= range.$lte)) return false;
        return true;
      };
      return {
        find: (filter: {
          userId?: string;
          tagIds?: { $in: string[] };
          hidden?: { $ne: boolean };
          _creationTime?: TimeRange;
          $or?: DateBranch[];
        }) => ({
          sort: () => ({
            toArray: async () =>
              linkStore.filter((l) => {
                if (filter.userId && l.userId !== filter.userId) return false;
                if (filter.hidden && l.hidden === filter.hidden.$ne)
                  return false;
                if (filter.tagIds) {
                  const ids = l.tagIds ?? [];
                  if (!ids.some((id) => filter.tagIds!.$in.includes(id))) {
                    return false;
                  }
                }
                if (filter.$or) {
                  const matched = filter.$or.some((branch) => {
                    if (
                      branch.publishedAt &&
                      "$exists" in branch.publishedAt &&
                      branch.publishedAt.$exists === false
                    ) {
                      return (
                        l.publishedAt === undefined &&
                        matchesRange(l._creationTime, branch._creationTime)
                      );
                    }
                    return matchesRange(
                      l.publishedAt,
                      branch.publishedAt as TimeRange | undefined,
                    );
                  });
                  if (!matched) return false;
                } else if (!matchesRange(l._creationTime, filter._creationTime)) {
                  return false;
                }
                return true;
              }),
          }),
        }),
      } as unknown as ReturnType<typeof mongo.col>;
    }

    throw new Error(`Unexpected collection: ${name}`);
  }) as unknown as typeof mongo.col);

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
