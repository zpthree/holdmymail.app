import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import * as mongo from "../db/mongo";
import { linkRoutes } from "./link";
import { publicRoutes } from "./public";

const app = new Hono()
  .route("/public", publicRoutes)
  .route("/link", linkRoutes);
const user = {
  _id: new ObjectId(),
  username: "share-test",
  name: "Zach Patrick",
  email: "share-test@example.test",
  linksPublic: true,
  subscriptionStatus: "active",
};
const screenshot = "data:image/jpeg;base64,/9j//9k=";
const link = {
  _id: new ObjectId(),
  userId: user._id.toHexString(),
  url: "https://example.test/article",
  screenshot,
  favorite: true,
};
const publicPath = `/public/${user.username}/links/${link._id}`;
const privatePath = `/link/${link._id}`;

function mockCollections({
  linksPublic = true,
  hidden,
}: { linksPublic?: boolean; hidden?: boolean } = {}) {
  let privateShareKey: string | undefined;
  const findLink = (
    filter: { _id: ObjectId; userId?: string; hidden?: { $ne: boolean }; privateShareKey?: string },
    options?: { projection?: { screenshot?: number } },
  ) => {
    if (
      !link._id.equals(filter._id) ||
      (filter.privateShareKey !== undefined && filter.privateShareKey !== privateShareKey) ||
      (filter.userId && filter.userId !== link.userId) ||
      (filter.hidden && filter.hidden.$ne === hidden)
    )
      return null;

    const doc = { ...link, hidden };
    if (options?.projection?.screenshot === 0) {
      const { screenshot, ...projected } = doc;
      return projected;
    }
    return doc;
  };

  spyOn(mongo, "col").mockImplementation(((name: string) => {
    const collections = {
      users: { findOne: () => ({ ...user, linksPublic }) },
      links: {
        findOne: findLink,
        findOneAndUpdate: (
          filter: { _id: ObjectId; userId: string },
          pipeline: [{ $set: { privateShareKey: { $ifNull: [string, string] } } }],
        ) => {
          if (!link._id.equals(filter._id) || filter.userId !== link.userId) return null;
          privateShareKey ??= pipeline[0].$set.privateShareKey.$ifNull[1];
          return { privateShareKey };
        },
        distinct: async () => [],
      },
      tokens: {
        findOne: ({ token }: { token: string }) => ({
          _id: new ObjectId(),
          userId:
            token === "owner" ? link.userId : new ObjectId().toHexString(),
          expiresAt: Date.now() + 60_000,
        }),
      },
    };
    if (!(name in collections))
      throw new Error(`Unexpected collection: ${name}`);
    return collections[
      name as keyof typeof collections
    ] as unknown as ReturnType<typeof mongo.col>;
  }) as unknown as typeof mongo.col);
}

afterEach(() => mock.restore());

test("a logged-out visitor receives the screenshot, firstName, and proxied avatarUrl for a public link and feed", async () => {
  mockCollections();
  const feedResponse = await app.request(`/public/${user.username}`);
  expect(feedResponse.status).toBe(200);
  const feedBody = await feedResponse.json();
  expect(feedBody.firstName).toBe("Zach");
  expect(feedBody.avatarUrl).toBe(`/public/${user.username}/avatar?s=160`);
  expect(feedBody.email).toBeUndefined();

  const response = await app.request(publicPath);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const body = await response.json();
  expect(body.firstName).toBe("Zach");
  expect(body.avatarUrl).toBe(`/public/${user.username}/avatar?s=80`);
  expect(body.link.screenshot).toBe(screenshot);
  expect(body.link.favorite).toBeUndefined();
});

test("GET /public/:username/avatar proxies Gravatar for public feed owners without exposing email hashes", async () => {
  mockCollections();
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response(pngBytes, {
      status: 200,
      headers: { "Content-Type": "image/png" },
    }),
  );

  const res = await app.request(`/public/${user.username}/avatar?s=160`);
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toBe("image/png");
  expect(res.headers.get("Cache-Control")).toContain("max-age=3600");
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(pngBytes);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(String(fetchSpy.mock.calls[0]?.[0])).toMatch(
    /^https:\/\/www\.gravatar\.com\/avatar\/[a-f0-9]{64}\?d=404&s=160$/,
  );
});

test("GET /public/:username/avatar returns 404 without hitting Gravatar for private non-commenters", async () => {
  const fetchSpy = spyOn(globalThis, "fetch");
  spyOn(mongo, "col").mockImplementation(((name: string) => {
    const collections = {
      users: {
        findOne: () => ({ ...user, linksPublic: false }),
      },
      linkComments: {
        findOne: () => null,
      },
    };
    if (!(name in collections)) throw new Error(`Unexpected collection: ${name}`);
    return collections[name as keyof typeof collections] as unknown as ReturnType<
      typeof mongo.col
    >;
  }) as unknown as typeof mongo.col);

  const res = await app.request(`/public/${user.username}/avatar?s=80`);
  expect(res.status).toBe(404);
  expect(fetchSpy).not.toHaveBeenCalled();
});

test.each([
  ["a hidden link", { hidden: true }],
  ["a link on a private feed", { linksPublic: false }],
] as const)(
  "a logged-out visitor cannot retrieve the screenshot for %s",
  async (_, visibility) => {
    mockCollections(visibility);
    const response = await app.request(publicPath);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Link not found" });

    const accountResponse = await app.request(privatePath);
    expect(accountResponse.status).toBe(401);
    expect(await accountResponse.json()).toEqual({ error: "Unauthorized" });
  },
);

test("only the authenticated owner can retrieve a private link screenshot", async () => {
  mockCollections({ hidden: true });
  const ownerResponse = await app.request(privatePath, {
    headers: { Authorization: "Bearer owner" },
  });
  expect(ownerResponse.status).toBe(200);
  expect((await ownerResponse.json()).screenshot).toBe(screenshot);

  const otherResponse = await app.request(privatePath, {
    headers: { Authorization: "Bearer other" },
  });
  expect(otherResponse.status).toBe(404);
  expect(await otherResponse.json()).toEqual({ error: "Link not found" });
});

test("anyone with the owner's private share URL can view the link", async () => {
  mockCollections({ hidden: true, linksPublic: false });
  const issue = (token: string) => app.request(`${privatePath}/share`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  expect((await app.request(`${privatePath}/share`, { method: "POST" })).status).toBe(401);
  expect((await issue("other")).status).toBe(404);
  const issued = await issue("owner");
  expect(issued.status).toBe(200);
  const { key } = await issued.json();
  expect(typeof key).toBe("string");
  expect(await (await issue("owner")).json()).toEqual({ key });

  const path = `/link/shared/${link._id}/`;
  expect((await app.request(path + "incorrect")).status).toBe(404);
  const shared = await app.request(path + key);
  expect(shared.status).toBe(200);
  expect(shared.headers.get("Cache-Control")).toBe("private, no-store");
  expect((await shared.json()).screenshot).toBe(screenshot);
  expect((await app.request(publicPath)).status).toBe(404);
});
