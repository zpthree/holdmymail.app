import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { ObjectId } from "mongodb";
import * as mongo from "../db/mongo";
import * as favicons from "../sourceFavicon";
import { senderRoutes } from "./sender";

afterEach(() => mock.restore());

test("source avatars are downloaded once, replaced on refresh, and preserved on a failed refresh", async () => {
  const owner = new ObjectId();
  const id = new ObjectId();
  const source = { _id: id, email: "mail@news.example" };
  spyOn(mongo, "col").mockImplementation(((name: string) => {
    if (name === "tokens") return { findOne: () => ({ _id: new ObjectId(), userId: String(owner), expiresAt: Date.now() + 60_000 }) };
    if (name === "users") return { findOne: () => ({ _id: owner, subscriptionStatus: "active" }) };
    if (name === "senders") return {
      findOne: (filter: { userId: string }) => filter.userId === String(owner) ? { ...source } : null,
      updateOne: (_: unknown, update: { $set: object }) => {
        Object.assign(source, update.$set);
        return { matchedCount: 1 };
      },
    };
    throw new Error(name);
  }) as unknown as typeof mongo.col);
  const download = spyOn(favicons, "downloadFavicon")
    .mockResolvedValueOnce({ image: "first", url: "https://news.example/assets/icon.png" })
    .mockResolvedValueOnce({ image: "second", url: "https://news.example/assets/icon.png" })
    .mockResolvedValueOnce(null);
  const timeout = mock((_request: Request, _seconds: number) => {});
  const request = (method = "GET") => senderRoutes.request(`/${id}/favicon`, {
    method, headers: { Authorization: "Bearer owner" },
  }, { timeout });
  expect(await (await request()).json()).toEqual({ image: "first", faviconUrl: "https://news.example/assets/icon.png" });
  expect(await (await request()).json()).toEqual({ image: "first", faviconUrl: "https://news.example/assets/icon.png" });
  expect(download).toHaveBeenCalledTimes(1);
  expect(download).toHaveBeenCalledWith("https://news.example/favicon.ico");
  expect((source as { faviconUrl?: string }).faviconUrl).toBe("https://news.example/assets/icon.png");
  expect(await (await request("POST")).json()).toEqual({ image: "second", faviconUrl: "https://news.example/assets/icon.png" });
  const [refreshRequest, idleSeconds] = timeout.mock.calls.at(-1)!;
  expect(refreshRequest.method).toBe("POST");
  expect(idleSeconds * 1000).toBeGreaterThan(favicons.FAVICON_DISCOVERY_BUDGET_MS);
  expect((await request("POST")).status).toBe(422);
  expect(await (await request()).json()).toEqual({ image: "second", faviconUrl: "https://news.example/assets/icon.png" });
  expect(download).toHaveBeenCalledTimes(3);
});
