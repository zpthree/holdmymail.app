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
};
const publicPath = `/public/${user.username}/links/${link._id}`;
const privatePath = `/link/${link._id}`;

function mockCollections({
  linksPublic = true,
  hidden,
}: { linksPublic?: boolean; hidden?: boolean } = {}) {
  const findLink = (
    filter: { _id: ObjectId; userId?: string; hidden?: { $ne: boolean } },
    options?: { projection?: { screenshot?: number } },
  ) => {
    if (
      !link._id.equals(filter._id) ||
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
      links: { findOne: findLink },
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

test("a logged-out visitor receives the screenshot for a public link", async () => {
  mockCollections();
  const response = await app.request(publicPath);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect((await response.json()).link.screenshot).toBe(screenshot);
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
