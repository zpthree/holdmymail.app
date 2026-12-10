import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { ObjectId } from "mongodb";
import * as mongo from "./mongo";
import * as linksDb from "./links";
import type { LinkDoc } from "./types";
import { applyProjection, matchesFilter } from "../test/mockMongo";

type StoredLink = LinkDoc & { _id: ObjectId };

function createLinksMock(initial: StoredLink[] = []) {
  const store: StoredLink[] = [...initial];
  let lastUpdateManyPipeline: unknown = null;

  spyOn(mongo, "col").mockImplementation(((name: string) => {
    if (name !== "links") throw new Error(`Unexpected collection: ${name}`);
    return {
      insertOne: async (doc: LinkDoc) => {
        const _id = new ObjectId();
        store.push({ ...doc, _id });
        return { insertedId: _id };
      },
      find: (
        filter: Record<string, unknown> = {},
        opts?: { projection?: Record<string, 0 | 1> },
      ) => {
        let matched = store.filter((d) => matchesFilter(d as unknown as Record<string, unknown>, filter));
        const cursor = {
          sort() {
            return cursor;
          },
          async toArray() {
            return matched.map((d) =>
              applyProjection(d as unknown as Record<string, unknown>, opts?.projection),
            );
          },
        };
        return cursor;
      },
      findOne: async (filter: { _id: ObjectId }) => {
        return store.find((d) => d._id.equals(filter._id)) ?? null;
      },
      updateOne: async (
        filter: { _id: ObjectId },
        update: { $set?: Partial<LinkDoc> },
      ) => {
        const doc = store.find((d) => d._id.equals(filter._id));
        if (!doc) return { matchedCount: 0, modifiedCount: 0 };
        if (update.$set) Object.assign(doc, update.$set);
        return { matchedCount: 1, modifiedCount: 1 };
      },
      updateMany: async (
        filter: { _id: { $in: ObjectId[] }; userId: string },
        pipeline: Array<{
          $set: {
            hidden: boolean;
            publishedAt: {
              $ifNull: [
                string,
                { $cond: [{ $eq: [string, boolean] }, number | string, string] },
              ];
            };
          };
        }>,
      ) => {
        lastUpdateManyPipeline = pipeline;
        const setStage = pipeline[0].$set;
        const hidden = setStage.hidden;
        const cond = setStage.publishedAt.$ifNull[1].$cond;
        const whenHidden = cond[1];
        let matchedCount = 0;
        for (const doc of store) {
          if (
            doc.userId === filter.userId &&
            filter._id.$in.some((id) => id.equals(doc._id))
          ) {
            matchedCount++;
            if (doc.publishedAt === undefined) {
              if (doc.hidden === true) {
                if (typeof whenHidden === "number") {
                  doc.publishedAt = whenHidden;
                }
              } else {
                doc.publishedAt = doc._creationTime;
              }
            }
            doc.hidden = hidden;
          }
        }
        return { matchedCount, modifiedCount: matchedCount };
      },
      aggregate: (pipeline: Record<string, unknown>[]) => ({
        toArray: async () => {
          let rows = store.map((d) => ({ ...d, _sortTime: d.publishedAt ?? d._creationTime }));
          for (const stage of pipeline) {
            if ("$match" in stage) {
              const m = stage.$match as Record<string, unknown>;
              rows = rows.filter((r) => {
                if (m.userId && r.userId !== m.userId) return false;
                if (m.hidden && r.hidden === (m.hidden as { $ne: boolean }).$ne) return false;
                if (Array.isArray(m.$or)) {
                  const ok = (m.$or as Array<Record<string, unknown>>).some((branch) => {
                    const st = branch._sortTime as { $lt?: number } | number | undefined;
                    if (typeof st === "object" && st.$lt !== undefined) {
                      return r._sortTime < st.$lt;
                    }
                    if (typeof st === "number" && branch._id) {
                      const ltId = (branch._id as { $lt: ObjectId }).$lt;
                      return r._sortTime === st && r._id.toHexString() < ltId.toHexString();
                    }
                    return false;
                  });
                  if (!ok) return false;
                }
                return true;
              });
            }
            if ("$sort" in stage) {
              rows.sort((a, b) => {
                if (b._sortTime !== a._sortTime) return b._sortTime - a._sortTime;
                return b._id.toHexString().localeCompare(a._id.toHexString());
              });
            }
            if ("$project" in stage) {
              const projection = stage.$project as Record<string, 0 | 1>;
              rows = rows.map((r) =>
                applyProjection(r as unknown as Record<string, unknown>, projection) as typeof r,
              );
            }
            if ("$limit" in stage) {
              rows = rows.slice(0, stage.$limit as number);
            }
          }
          return rows.map(({ _sortTime: _, ...rest }) => rest);
        },
      }),
    } as unknown as ReturnType<typeof mongo.col>;
  }) as unknown as typeof mongo.col);

  return { store, getLastUpdateManyPipeline: () => lastUpdateManyPipeline };
}

afterEach(() => mock.restore());

test("an existing link can be favorited and unfavorited", async () => {
  const _id = new ObjectId();
  createLinksMock([{ _id, userId: "owner", url: "https://example.test", _creationTime: 1000 }]);
  const id = _id.toHexString();
  for (const favorite of [true, false]) {
    await linksDb.update(id, { favorite });
    expect((await linksDb.getById(id))?.favorite).toBe(favorite);
  }
});

describe("resolvePublishedAt", () => {
  test("sets publishedAt only on the first time a hidden link becomes public", () => {
    // Hidden link made public for the first time
    expect(
      linksDb.resolvePublishedAt(
        { hidden: true, publishedAt: undefined, _creationTime: 1_000 },
        false,
        5_000,
      ),
    ).toBe(5_000);

    // Hidden link kept hidden
    expect(
      linksDb.resolvePublishedAt(
        { hidden: true, publishedAt: undefined, _creationTime: 1_000 },
        true,
        5_000,
      ),
    ).toBeUndefined();

    // Previously published link hidden and re-published keeps first publishedAt
    expect(
      linksDb.resolvePublishedAt(
        { hidden: false, publishedAt: 2_000, _creationTime: 1_000 },
        true,
        5_000,
      ),
    ).toBe(2_000);
    expect(
      linksDb.resolvePublishedAt(
        { hidden: true, publishedAt: 2_000, _creationTime: 1_000 },
        false,
        9_000,
      ),
    ).toBe(2_000);

    // Legacy public link (no publishedAt) preserves _creationTime when hidden or kept public
    expect(
      linksDb.resolvePublishedAt(
        { hidden: undefined, publishedAt: undefined, _creationTime: 1_000 },
        true,
        5_000,
      ),
    ).toBe(1_000);
    expect(
      linksDb.resolvePublishedAt(
        { hidden: false, publishedAt: undefined, _creationTime: 1_000 },
        false,
        5_000,
      ),
    ).toBe(1_000);
  });
});

describe("links db publishedAt lifecycle", () => {
  test("create sets publishedAt for public links and leaves it unset for hidden links", async () => {
    createLinksMock();

    const publicLink = await linksDb.create({
      userId: "u1",
      url: "https://example.test/public",
    });
    expect(publicLink?.publishedAt).toBe(publicLink?._creationTime);

    const hiddenLink = await linksDb.create({
      userId: "u1",
      url: "https://example.test/hidden",
      hidden: true,
    });
    expect(hiddenLink?.publishedAt).toBeUndefined();
  });

  test("update sets publishedAt on first unhide and never overwrites it on subsequent toggles", async () => {
    const hiddenId = new ObjectId();
    const legacyPublicId = new ObjectId();
    createLinksMock([
      {
        _id: hiddenId,
        userId: "u1",
        url: "https://example.test/private",
        hidden: true,
        _creationTime: 1_000,
      },
      {
        _id: legacyPublicId,
        userId: "u1",
        url: "https://example.test/legacy-public",
        _creationTime: 2_000,
      },
    ]);

    const published = await linksDb.update(hiddenId.toHexString(), { hidden: false });
    expect(published?.hidden).toBe(false);
    expect(published?.publishedAt).toBeGreaterThan(1_000);
    const firstPublishedAt = published!.publishedAt!;

    // Re-hiding and re-publishing preserves the first publishedAt
    await linksDb.update(hiddenId.toHexString(), { hidden: true });
    const republished = await linksDb.update(hiddenId.toHexString(), { hidden: false });
    expect(republished?.publishedAt).toBe(firstPublishedAt);

    // Hiding a legacy public link backfills _creationTime so unhiding keeps _creationTime
    const hiddenLegacy = await linksDb.update(legacyPublicId.toHexString(), { hidden: true });
    expect(hiddenLegacy?.publishedAt).toBe(2_000);
    const unhiddenLegacy = await linksDb.update(legacyPublicId.toHexString(), { hidden: false });
    expect(unhiddenLegacy?.publishedAt).toBe(2_000);
  });

  test("setHidden sets publishedAt only for first-time published links", async () => {
    const neverPublished = new ObjectId();
    const alreadyPublished = new ObjectId();
    const legacyPublic = new ObjectId();
    const { store } = createLinksMock([
      {
        _id: neverPublished,
        userId: "u1",
        url: "https://example.test/1",
        hidden: true,
        _creationTime: 1_000,
      },
      {
        _id: alreadyPublished,
        userId: "u1",
        url: "https://example.test/2",
        hidden: true,
        publishedAt: 3_000,
        _creationTime: 1_000,
      },
      {
        _id: legacyPublic,
        userId: "u1",
        url: "https://example.test/3",
        _creationTime: 2_000,
      },
    ]);

    const count = await linksDb.setHidden(
      "u1",
      [neverPublished.toHexString(), alreadyPublished.toHexString(), legacyPublic.toHexString()],
      false,
    );
    expect(count).toBe(3);
    expect(store[0].publishedAt).toBeGreaterThan(3_000);
    expect(store[1].publishedAt).toBe(3_000);
    expect(store[2].publishedAt).toBe(2_000);
  });

  test("paginatedListByUser sorts by publishedAt ?? _creationTime and paginates with compound cursors", async () => {
    const oldPrivatePublishedLate = new ObjectId();
    const middleLink = new ObjectId();
    const oldestLink = new ObjectId();
    createLinksMock([
      {
        _id: oldestLink,
        userId: "u1",
        url: "https://example.test/oldest",
        publishedAt: 1_000,
        _creationTime: 1_000,
      },
      {
        _id: middleLink,
        userId: "u1",
        url: "https://example.test/middle",
        _creationTime: 2_000,
      },
      {
        _id: oldPrivatePublishedLate,
        userId: "u1",
        url: "https://example.test/published-late",
        publishedAt: 5_000,
        _creationTime: 500,
      },
    ]);

    const page1 = await linksDb.paginatedListByUser("u1", 2, null, { publicOnly: true });
    expect(page1.page.map((l) => l.url)).toEqual([
      "https://example.test/published-late",
      "https://example.test/middle",
    ]);
    expect(page1.isDone).toBe(false);
    expect(page1.continueCursor).toBe(`2000_${middleLink.toHexString()}`);

    const page2 = await linksDb.paginatedListByUser("u1", 2, page1.continueCursor, { publicOnly: true });
    expect(page2.page.map((l) => l.url)).toEqual([
      "https://example.test/oldest",
    ]);
    expect(page2.isDone).toBe(true);
  });

  test("paginatedListByUser and listByUser include valid JPEG screenshots whether or not ogImage is present", async () => {
    const screenshot = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    const withOgAndShot = new ObjectId();
    const withShotOnly = new ObjectId();
    const withInvalidShot = new ObjectId();
    createLinksMock([
      {
        _id: withOgAndShot,
        userId: "u1",
        url: "https://example.test/has-og",
        ogImage: "https://example.test/og.jpg",
        screenshot,
        _creationTime: 3_000,
      },
      {
        _id: withShotOnly,
        userId: "u1",
        url: "https://example.test/shot-only",
        screenshot,
        _creationTime: 2_000,
      },
      {
        _id: withInvalidShot,
        userId: "u1",
        url: "https://example.test/bad-shot",
        screenshot: "data:image/png;base64,notjpeg",
        _creationTime: 1_000,
      },
    ]);

    const paged = await linksDb.paginatedListByUser("u1", 10, null);
    expect(paged.page.map((l) => [l.url, l.ogImage, l.screenshot])).toEqual([
      ["https://example.test/has-og", "https://example.test/og.jpg", screenshot],
      ["https://example.test/shot-only", undefined, screenshot],
      ["https://example.test/bad-shot", undefined, undefined],
    ]);

    const all = await linksDb.listByUser("u1");
    expect(all.map((l) => [l.url, l.ogImage, l.screenshot])).toEqual([
      ["https://example.test/has-og", "https://example.test/og.jpg", screenshot],
      ["https://example.test/shot-only", undefined, screenshot],
      ["https://example.test/bad-shot", undefined, undefined],
    ]);
  });

  test("getPreviewImages returns screenshot alongside ogImage when present", async () => {
    const screenshot = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    createLinksMock([
      {
        _id: new ObjectId(),
        userId: "u1",
        url: "https://example.test/with-og",
        ogImage: "https://example.test/og.jpg",
        screenshot,
        _creationTime: 2_000,
      },
      {
        _id: new ObjectId(),
        userId: "u1",
        url: "https://example.test/with-shot",
        screenshot,
        _creationTime: 1_000,
      },
    ]);

    const previews = await linksDb.getPreviewImages(
      "u1",
      ["https://example.test/with-og", "https://example.test/with-shot"],
      false,
    );
    expect(previews.get("https://example.test/with-og")).toEqual({
      ogImage: "https://example.test/og.jpg",
      screenshot,
    });
    expect(previews.get("https://example.test/with-shot")).toEqual({
      screenshot,
    });
  });
});
