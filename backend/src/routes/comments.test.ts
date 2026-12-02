import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import * as mongo from "../db/mongo";
import { linkRoutes } from "./link";
import { publicRoutes } from "./public";

const app = new Hono()
  .route("/public", publicRoutes)
  .route("/link", linkRoutes);

interface StoredComment {
  _id: ObjectId;
  linkId: string;
  userId: string;
  username: string;
  parentId?: string;
  body: string;
  _creationTime: number;
}

function setupMocks({
  linksPublic = true,
  hidden = false,
}: { linksPublic?: boolean; hidden?: boolean } = {}) {
  const owner = {
    _id: new ObjectId(),
    username: "alice",
    name: "Alice Wonderland",
    email: "alice@example.test",
    linksPublic,
    subscriptionStatus: "active",
  };
  const commenter = {
    _id: new ObjectId(),
    username: "bob",
    name: "Bob Builder",
    email: "bob@example.test",
    linksPublic: false,
    subscriptionStatus: "none",
  };
  const bystander = {
    _id: new ObjectId(),
    username: "carol",
    email: "carol@example.test",
    linksPublic: false,
    subscriptionStatus: "active",
  };

  const usersList = [owner, commenter, bystander];
  const link = {
    _id: new ObjectId(),
    userId: owner._id.toHexString(),
    url: "https://example.test/post",
    title: "Interesting Post",
    hidden,
    _creationTime: Date.now(),
  };
  const otherLink = {
    _id: new ObjectId(),
    userId: owner._id.toHexString(),
    url: "https://example.test/other",
    title: "Other Post",
    hidden: false,
    _creationTime: Date.now(),
  };

  const linksStore = [link, otherLink];
  const commentsStore: StoredComment[] = [];

  const tokensByValue: Record<string, string> = {
    "owner-token": owner._id.toHexString(),
    "bob-token": commenter._id.toHexString(),
    "carol-token": bystander._id.toHexString(),
  };

  spyOn(mongo, "col").mockImplementation(((name: string) => {
    const collections = {
      users: {
        findOne: (filter: { _id?: ObjectId; username?: string }) => {
          if (filter._id) {
            return usersList.find((u) => u._id.equals(filter._id!)) ?? null;
          }
          if (filter.username) {
            return usersList.find((u) => u.username === filter.username) ?? null;
          }
          return null;
        },
        find: (filter: { _id?: { $in: ObjectId[] } }) => ({
          toArray: async () => {
            if (filter._id?.$in) {
              return usersList.filter((u) =>
                filter._id!.$in.some((oid) => oid.equals(u._id)),
              );
            }
            return usersList;
          },
        }),
      },
      tokens: {
        findOne: ({ token }: { token: string }) => {
          const userId = tokensByValue[token];
          if (!userId) return null;
          return {
            _id: new ObjectId(),
            token,
            userId,
            expiresAt: Date.now() + 60_000,
          };
        },
      },
      links: {
        findOne: (filter: {
          _id?: ObjectId;
          userId?: string;
          hidden?: { $ne: boolean };
        }) => {
          return (
            linksStore.find((l) => {
              if (filter._id && !l._id.equals(filter._id)) return false;
              if (filter.userId && l.userId !== filter.userId) return false;
              if (filter.hidden && l.hidden === filter.hidden.$ne) return false;
              return true;
            }) ?? null
          );
        },
        deleteOne: ({ _id }: { _id: ObjectId }) => {
          const idx = linksStore.findIndex((l) => l._id.equals(_id));
          if (idx >= 0) linksStore.splice(idx, 1);
          return { deletedCount: idx >= 0 ? 1 : 0 };
        },
      },
      linkComments: {
        find: (filter: { linkId?: string }) => ({
          sort: () => ({
            toArray: async () =>
              commentsStore.filter((c) =>
                filter.linkId ? c.linkId === filter.linkId : true,
              ),
          }),
        }),
        findOne: (filter: { _id?: ObjectId }) =>
          commentsStore.find((c) => filter._id && c._id.equals(filter._id)) ??
          null,
        insertOne: async (doc: Omit<StoredComment, "_id">) => {
          const _id = new ObjectId();
          commentsStore.push({ _id, ...doc });
          return { insertedId: _id };
        },
        deleteMany: async (filter: {
          _id?: { $in: ObjectId[] };
          linkId?: string;
        }) => {
          let deletedCount = 0;
          for (let i = commentsStore.length - 1; i >= 0; i--) {
            const c = commentsStore[i];
            const matchesId = filter._id
              ? filter._id.$in.some((oid) => oid.equals(c._id))
              : true;
            const matchesLink = filter.linkId
              ? c.linkId === filter.linkId
              : true;
            if (matchesId && matchesLink) {
              commentsStore.splice(i, 1);
              deletedCount++;
            }
          }
          return { deletedCount };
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

  return {
    owner,
    commenter,
    bystander,
    link,
    otherLink,
    commentsStore,
    publicCommentsPath: `/public/${owner.username}/links/${link._id}/comments`,
    privateCommentsPath: `/link/${link._id}/comments`,
  };
}

afterEach(() => mock.restore());

describe("public link comments", () => {
  test("supports commenting, replying, listing, and cascade deletion with authorization", async () => {
    const { publicCommentsPath, commentsStore } = setupMocks();

    // Logged-out visitor can list empty comments
    const initialRes = await app.request(publicCommentsPath);
    expect(initialRes.status).toBe(200);
    expect(await initialRes.json()).toEqual({ comments: [] });

    // Logged-out visitor cannot post
    const unauthPost = await app.request(publicCommentsPath, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: "Hello!" }),
    });
    expect(unauthPost.status).toBe(401);

    // Bob posts a top-level comment
    const bobPost = await app.request(publicCommentsPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer bob-token",
      },
      body: JSON.stringify({ body: "  Great find!  " }),
    });
    expect(bobPost.status).toBe(201);
    const bobComment = await bobPost.json();
    expect(bobComment.username).toBe("bob");
    expect(bobComment.firstName).toBe("Bob");
    expect(bobComment.avatarUrl).toMatch(
      /^https:\/\/www\.gravatar\.com\/avatar\/[a-f0-9]{64}\?d=404&s=80$/,
    );
    expect(bobComment.body).toBe("Great find!");
    expect(bobComment.isLinkOwner).toBe(false);
    expect(bobComment.userId).toBeUndefined();
    expect(bobComment.email).toBeUndefined();

    // Alice (link owner) replies to Bob's comment
    const aliceReply = await app.request(publicCommentsPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer owner-token",
      },
      body: JSON.stringify({
        body: "Thanks Bob!",
        parentId: bobComment._id,
      }),
    });
    expect(aliceReply.status).toBe(201);
    const replyDoc = await aliceReply.json();
    expect(replyDoc.username).toBe("alice");
    expect(replyDoc.firstName).toBe("Alice");
    expect(replyDoc.avatarUrl).toMatch(
      /^https:\/\/www\.gravatar\.com\/avatar\/[a-f0-9]{64}\?d=404&s=80$/,
    );
    expect(replyDoc.parentId).toBe(bobComment._id);
    expect(replyDoc.isLinkOwner).toBe(true);

    // Carol (no profile name set) replies to Alice's reply — firstName falls back to username
    const carolReply = await app.request(publicCommentsPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer carol-token",
      },
      body: JSON.stringify({
        body: "I agree!",
        parentId: replyDoc._id,
      }),
    });
    expect(carolReply.status).toBe(201);
    const nestedDoc = await carolReply.json();
    expect(nestedDoc.firstName).toBe("carol");
    expect(nestedDoc.parentId).toBe(replyDoc._id);

    // Listing returns all 3 comments chronologically with hydrated firstName and avatarUrl
    const listRes = await app.request(publicCommentsPath);
    expect(listRes.status).toBe(200);
    const { comments } = await listRes.json();
    expect(comments.map((c: { _id: string }) => c._id)).toEqual([
      bobComment._id,
      replyDoc._id,
      nestedDoc._id,
    ]);
    expect(comments.map((c: { firstName: string }) => c.firstName)).toEqual([
      "Bob",
      "Alice",
      "carol",
    ]);
    expect(
      comments.every((c: { avatarUrl?: string }) =>
        Boolean(c.avatarUrl?.startsWith("https://www.gravatar.com/avatar/")),
      ),
    ).toBe(true);

    // Carol cannot delete Bob's comment
    const forbiddenDelete = await app.request(
      `${publicCommentsPath}/${bobComment._id}`,
      {
        method: "DELETE",
        headers: { Authorization: "Bearer carol-token" },
      },
    );
    expect(forbiddenDelete.status).toBe(403);

    // Link owner (Alice) can delete Bob's comment, cascading to replies
    const ownerDelete = await app.request(
      `${publicCommentsPath}/${bobComment._id}`,
      {
        method: "DELETE",
        headers: { Authorization: "Bearer owner-token" },
      },
    );
    expect(ownerDelete.status).toBe(200);
    const { deletedIds } = await ownerDelete.json();
    expect(deletedIds).toEqual([bobComment._id, replyDoc._id, nestedDoc._id]);
    expect(commentsStore.length).toBe(0);
  });

  test("validates body length and parentId belonging to the same link", async () => {
    const { publicCommentsPath, otherLink, commentsStore } = setupMocks();

    const emptyRes = await app.request(publicCommentsPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer bob-token",
      },
      body: JSON.stringify({ body: "   " }),
    });
    expect(emptyRes.status).toBe(400);

    const tooLongRes = await app.request(publicCommentsPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer bob-token",
      },
      body: JSON.stringify({ body: "a".repeat(2001) }),
    });
    expect(tooLongRes.status).toBe(400);

    // Seed a comment on a different link
    const foreignCommentId = new ObjectId();
    commentsStore.push({
      _id: foreignCommentId,
      linkId: otherLink._id.toHexString(),
      userId: new ObjectId().toHexString(),
      username: "bob",
      body: "On another link",
      _creationTime: Date.now(),
    });

    const crossLinkReply = await app.request(publicCommentsPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer bob-token",
      },
      body: JSON.stringify({
        body: "Cross-link reply",
        parentId: foreignCommentId.toHexString(),
      }),
    });
    expect(crossLinkReply.status).toBe(404);
  });

  test("returns 404 for hidden links and private feeds on public endpoints", async () => {
    const hiddenSetup = setupMocks({ hidden: true });
    const hiddenRes = await app.request(hiddenSetup.publicCommentsPath);
    expect(hiddenRes.status).toBe(404);

    mock.restore();
    const privateSetup = setupMocks({ linksPublic: false });
    const privateRes = await app.request(privateSetup.publicCommentsPath);
    expect(privateRes.status).toBe(404);
  });
});

describe("owner link comments", () => {
  test("owner can comment, reply, and delete on a hidden link, and deleting the link removes comments", async () => {
    const { privateCommentsPath, link, commentsStore } = setupMocks({
      hidden: true,
    });

    const postRes = await app.request(privateCommentsPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer owner-token",
      },
      body: JSON.stringify({ body: "Private note on this link" }),
    });
    expect(postRes.status).toBe(201);
    const created = await postRes.json();
    expect(created.isLinkOwner).toBe(true);

    // Non-owner cannot access /link/:id/comments
    const otherRes = await app.request(privateCommentsPath, {
      headers: { Authorization: "Bearer carol-token" },
    });
    expect(otherRes.status).toBe(404);

    // Owner lists comments
    const listRes = await app.request(privateCommentsPath, {
      headers: { Authorization: "Bearer owner-token" },
    });
    expect(listRes.status).toBe(200);
    expect((await listRes.json()).comments).toHaveLength(1);

    // Deleting the link cleans up its comments
    const delLinkRes = await app.request(`/link/${link._id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer owner-token" },
    });
    expect(delLinkRes.status).toBe(200);
    expect(commentsStore.length).toBe(0);
  });
});
