import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import { createMockMongo } from "../test/mockMongo";
import * as fetchPublicUrlModule from "../fetchPublicUrl";
import { linkRoutes } from "./link";

const app = new Hono().route("/link", linkRoutes);

const user = {
  _id: new ObjectId(),
  username: "link-save-test",
  email: "link-save-test@example.test",
  linksPublic: true,
  newLinksPublic: true,
  subscriptionStatus: "active",
};

const validScreenshot = "data:image/jpeg;base64,/9j//9k=";

function setupMock() {
  const { collections } = createMockMongo(
    {
      users: [{ ...user }],
      links: [],
      tags: [],
    },
    {
      tokens: {
        owner: user._id.toHexString(),
      },
    },
  );
  return collections;
}

function mockOgHtml(html: string) {
  spyOn(fetchPublicUrlModule, "fetchPublicUrl").mockImplementation(async (url) => ({
    res: new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    }),
    url,
  }));
}

afterEach(() => mock.restore());

test("POST /link accepts standalone screenshot and custom ogImage override", async () => {
  const collections = setupMock();
  mockOgHtml(
    '<html><head><meta property="og:title" content="Fetched Title"><meta property="og:image" content="https://example.test/default-og.jpg"></head></html>',
  );

  const response = await app.request("/link", {
    method: "POST",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: "https://example.test/article",
      screenshot: validScreenshot,
      ogImage: "https://cdn.example.test/chosen-photo.jpg",
    }),
  });

  expect(response.status).toBe(201);
  const saved = await response.json();
  expect(saved.ogImage).toBe("https://cdn.example.test/chosen-photo.jpg");

  // Stored document includes both the overridden ogImage and the standalone screenshot
  const stored = await collections.links.findOne({ _id: new ObjectId(saved._id) });
  expect(stored?.ogImage).toBe("https://cdn.example.test/chosen-photo.jpg");
  expect(stored?.screenshot).toBe(validScreenshot);
});

test("POST /link falls back to fetched og:image when ogImage is omitted or blank", async () => {
  setupMock();
  mockOgHtml(
    '<html><head><meta property="og:image" content="https://example.test/default-og.jpg"></head></html>',
  );

  const response = await app.request("/link", {
    method: "POST",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: "https://example.test/article",
      ogImage: "   ",
    }),
  });

  expect(response.status).toBe(201);
  const saved = await response.json();
  expect(saved.ogImage).toBe("https://example.test/default-og.jpg");
});

test.each([
  ["non-http scheme", "javascript:alert(1)"],
  ["data URI", "data:image/png;base64,AAAA"],
  ["embedded credentials", "https://user:pass@example.test/img.jpg"],
  ["malformed URL", "not-a-url"],
  ["oversized URL", "https://example.test/" + "a".repeat(2050)],
  ["oversized after percent-encoding", "https://example.test/" + "é".repeat(700)],
  ["non-string value", 12345],
])("POST /link rejects invalid ogImage (%s)", async (_label, badOgImage) => {
  setupMock();
  const response = await app.request("/link", {
    method: "POST",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: "https://example.test/article",
      ogImage: badOgImage,
    }),
  });

  expect(response.status).toBe(400);
  const body = await response.json();
  expect(body.error).toContain("ogImage");
});

test("POST /link/hidden accepts custom ogImage and marks link hidden", async () => {
  const collections = setupMock();
  mockOgHtml(
    '<html><head><meta property="og:image" content="https://example.test/default-og.jpg"></head></html>',
  );

  const response = await app.request("/link/hidden", {
    method: "POST",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: "https://example.test/hidden-article",
      ogImage: "https://cdn.example.test/hidden-photo.jpg",
    }),
  });

  expect(response.status).toBe(201);
  const saved = await response.json();
  expect(saved.hidden).toBe(true);
  expect(saved.ogImage).toBe("https://cdn.example.test/hidden-photo.jpg");

  const stored = await collections.links.findOne({ _id: new ObjectId(saved._id) });
  expect(stored?.hidden).toBe(true);
  expect(stored?.ogImage).toBe("https://cdn.example.test/hidden-photo.jpg");
});

test("POST /link/pinned accepts custom ogImage alongside required screenshot", async () => {
  const collections = setupMock();
  mockOgHtml(
    '<html><head><meta property="og:image" content="https://example.test/default-og.jpg"></head></html>',
  );

  const response = await app.request("/link/pinned", {
    method: "POST",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: "https://example.test/pinned-article",
      screenshot: validScreenshot,
      ogImage: "https://cdn.example.test/pinned-photo.jpg",
    }),
  });

  expect(response.status).toBe(201);
  const saved = await response.json();
  expect(saved.ogImage).toBe("https://cdn.example.test/pinned-photo.jpg");

  const stored = await collections.links.findOne({ _id: new ObjectId(saved._id) });
  expect(stored?.ogImage).toBe("https://cdn.example.test/pinned-photo.jpg");
  expect(stored?.screenshot).toBe(validScreenshot);
});

test("PUT /link/:id updates URL when valid and rejects invalid URLs", async () => {
  const collections = setupMock();
  mockOgHtml("<html><head><title>Initial</title></head></html>");

  const createRes = await app.request("/link", {
    method: "POST",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url: "https://example.test/original" }),
  });
  expect(createRes.status).toBe(201);
  const created = await createRes.json();

  const updateRes = await app.request(`/link/${created._id}`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url: "  https://example.test/updated  " }),
  });
  expect(updateRes.status).toBe(200);
  const updated = await updateRes.json();
  expect(updated.url).toBe("https://example.test/updated");

  const stored = await collections.links.findOne({ _id: new ObjectId(created._id) });
  expect(stored?.url).toBe("https://example.test/updated");

  const invalidRes = await app.request(`/link/${created._id}`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url: "javascript:alert(1)" }),
  });
  expect(invalidRes.status).toBe(400);
  const invalidBody = await invalidRes.json();
  expect(invalidBody.error).toContain("URL");
});

test("POST /link and PUT /link/:id persist and validate affiliate flag", async () => {
  const collections = setupMock();
  mockOgHtml("<html><head><title>Promo</title></head></html>");

  const badCreate = await app.request("/link", {
    method: "POST",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url: "https://example.test/deal", affiliate: "yes" }),
  });
  expect(badCreate.status).toBe(400);

  const createRes = await app.request("/link", {
    method: "POST",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url: "https://example.test/deal", affiliate: true }),
  });
  expect(createRes.status).toBe(201);
  const created = await createRes.json();
  expect(created.affiliate).toBe(true);

  const shareRes = await app.request(`/link/${created._id}/share`, {
    method: "POST",
    headers: { Authorization: "Bearer owner" },
  });
  expect(shareRes.status).toBe(200);
  const { key } = await shareRes.json();

  const sharedLinkRes = await app.request(`/link/shared/${created._id}/${key}`);
  expect(sharedLinkRes.status).toBe(200);
  const sharedLink = await sharedLinkRes.json();
  expect(sharedLink.affiliate).toBe(true);

  const badUpdate = await app.request(`/link/${created._id}`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ affiliate: 1 }),
  });
  expect(badUpdate.status).toBe(400);

  const clearRes = await app.request(`/link/${created._id}`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ affiliate: false }),
  });
  expect(clearRes.status).toBe(200);
  const cleared = await clearRes.json();
  expect(cleared.affiliate).toBe(false);

  const stored = await collections.links.findOne({ _id: new ObjectId(created._id) });
  expect(stored?.affiliate).toBe(false);
});
