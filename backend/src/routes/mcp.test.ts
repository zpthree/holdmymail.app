import { afterEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { ObjectId } from "mongodb";
import { createMockMongo } from "../test/mockMongo";
import { buildDigestHtml } from "../emails/digest";
import { readDigestItems } from "../emails/digestItems";
import { apiKeys, documents, users } from "../db";
import { apiKeyRoutes } from "./apiKey";
import { documentRoutes } from "./document";
import { mcpRoutes } from "./mcp";
import { searchRoutes } from "./search";

const app = new Hono()
  .route("/api-keys", apiKeyRoutes)
  .route("/document", documentRoutes)
  .route("/mcp", mcpRoutes)
  .route("/search", searchRoutes);

const owner = {
  _id: new ObjectId(),
  username: "zach",
  email: "zach@example.test",
  subscriptionStatus: "active",
  digestFrequency: "daily",
  digestTime: "09:00",
  timezone: "UTC",
  credentialVersion: 0,
};
const otherUser = {
  _id: new ObjectId(),
  username: "other",
  email: "other@example.test",
  subscriptionStatus: "active",
  credentialVersion: 0,
};
const unsubscribedUser = {
  _id: new ObjectId(),
  username: "freeuser",
  email: "free@example.test",
  subscriptionStatus: "canceled",
  credentialVersion: 0,
};
const ownerId = owner._id.toHexString();
const otherUserId = otherUser._id.toHexString();
const unsubscribedUserId = unsubscribedUser._id.toHexString();

const ownerSession = {
  _id: new ObjectId(),
  token: "session-owner",
  userId: ownerId,
  expiresAt: Date.now() + 60_000,
  credentialVersion: 0,
  _creationTime: Date.now(),
};
const otherSession = {
  _id: new ObjectId(),
  token: "session-other",
  userId: otherUserId,
  expiresAt: Date.now() + 60_000,
  credentialVersion: 0,
  _creationTime: Date.now(),
};
const unsubscribedSession = {
  _id: new ObjectId(),
  token: "session-free",
  userId: unsubscribedUserId,
  expiresAt: Date.now() + 60_000,
  credentialVersion: 0,
  _creationTime: Date.now(),
};

let cleanup: (() => void) | null = null;

afterEach(() => {
  cleanup?.();
  cleanup = null;
});

function setupDb() {
  const mockDb = createMockMongo({
    users: [owner, otherUser, unsubscribedUser],
    tokens: [ownerSession, otherSession, unsubscribedSession],
    apiKeys: [],
    documents: [],
    links: [],
    tags: [],
    emails: [],
    senders: [],
    digests: [],
    linkComments: [],
    verificationTokens: [],
    passwordResetTokens: [],
  });
  cleanup = mockDb.restore;
  return mockDb;
}

async function mcpRpc(apiKey: string, payload: Record<string, unknown>) {
  return app.request("/mcp", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(payload),
  });
}

describe("MCP, API keys, and Markdown documents", () => {
  test("creates API key, calls MCP save_document, searches it, enforces isolation, and revokes key", async () => {
    setupDb();

    // 1. Create an API key as owner
    const createKeyRes = await app.request("/api-keys", {
      method: "POST",
      headers: {
        Authorization: "Bearer session-owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "T3 Code" }),
    });
    expect(createKeyRes.status).toBe(201);
    const { key, token } = (await createKeyRes.json()) as {
      key: { _id: string; name: string; keyPrefix: string };
      token: string;
    };
    expect(token.startsWith("hmm_")).toBe(true);
    expect(key.name).toBe("T3 Code");

    // 2. Unauthenticated MCP request fails; GET /mcp returns 405 with Allow: POST
    const unauthRes = await app.request("/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(unauthRes.status).toBe(401);

    const getMcpRes = await app.request("/mcp", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(getMcpRes.status).toBe(405);
    expect(getMcpRes.headers.get("allow")).toBe("POST");

    // 3. List MCP tools
    const listRes = await mcpRpc(token, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    const toolNames = listBody.result.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual(["save_document", "save_link"]);

    // 4. Save a Markdown document via MCP
    const saveDocRes = await mcpRpc(token, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "save_document",
        arguments: {
          title: "Architecture Summary",
          body: "# Summary\n\nHosted **Streamable HTTP** MCP works cleanly.",
          tags: ["mcp", "architecture"],
        },
      },
    });
    expect(saveDocRes.status).toBe(200);
    const saveDocBody = (await saveDocRes.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const savedMeta = JSON.parse(saveDocBody.result.content[0].text) as {
      id: string;
      title: string;
      appUrl: string;
    };
    expect(savedMeta.title).toBe("Architecture Summary");
    expect(savedMeta.appUrl).toContain(`/documents/${savedMeta.id}`);

    // 5. List returns lightweight snippets without full body; unknown tag filter returns empty
    const listDocsRes = await app.request("/document?limit=25", {
      headers: { Authorization: "Bearer session-owner" },
    });
    expect(listDocsRes.status).toBe(200);
    const listDocsBody = (await listDocsRes.json()) as {
      items: Array<{ _id: string; title: string; snippet: string; body?: string }>;
    };
    expect(listDocsBody.items).toHaveLength(1);
    expect(listDocsBody.items[0].body).toBeUndefined();
    expect(listDocsBody.items[0].snippet).toContain("Streamable HTTP");
    expect(listDocsBody.items[0].snippet).not.toContain("**");

    const unknownTagRes = await app.request("/document?tag=nonexistent&limit=25", {
      headers: { Authorization: "Bearer session-owner" },
    });
    expect(unknownTagRes.status).toBe(200);
    const unknownTagBody = (await unknownTagRes.json()) as { items: unknown[] };
    expect(unknownTagBody.items).toHaveLength(0);

    // 6. Owner can read the full document via REST; array PATCH is rejected
    const getDocRes = await app.request(`/document/${savedMeta.id}`, {
      headers: { Authorization: "Bearer session-owner" },
    });
    expect(getDocRes.status).toBe(200);
    const doc = (await getDocRes.json()) as { title: string; body: string; source: string };
    expect(doc.source).toBe("mcp");
    expect(doc.body).toContain("Streamable HTTP");

    const badPatchRes = await app.request(`/document/${savedMeta.id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer session-owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify([]),
    });
    expect(badPatchRes.status).toBe(400);

    // 7. Other user cannot read owner's document
    const otherGetRes = await app.request(`/document/${savedMeta.id}`, {
      headers: { Authorization: "Bearer session-other" },
    });
    expect(otherGetRes.status).toBe(404);

    // 8. Document is searchable via GET /search with markdown stripped in snippet
    const searchRes = await app.request("/search?q=Streamable&type=documents", {
      headers: { Authorization: "Bearer session-owner" },
    });
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      documents: Array<{ _id: string; title: string; snippet?: string }>;
      counts: { documents: number };
    };
    expect(searchBody.counts.documents).toBe(1);
    expect(searchBody.documents[0]._id).toBe(savedMeta.id);
    expect(searchBody.documents[0].snippet).toContain("Streamable HTTP");
    expect(searchBody.documents[0].snippet).not.toContain("**");

    // 9. Digest HTML includes saved notes and readDigestItems parses them back
    const digestHtml = buildDigestHtml(
      [],
      new Date(),
      "digest-1",
      "weekly",
      [],
      [],
      [
        {
          _id: savedMeta.id,
          title: savedMeta.title,
          snippet: "Hosted Streamable HTTP MCP works cleanly.",
          createdAt: Date.now(),
        },
      ],
    );
    expect(digestHtml).toContain("Saved Notes");
    expect(digestHtml).toContain("Architecture Summary");
    const parsedDigest = readDigestItems(digestHtml);
    expect(parsedDigest.documents).toHaveLength(1);
    expect(parsedDigest.documents[0].id).toBe(savedMeta.id);
    expect(parsedDigest.documents[0].title).toBe("Architecture Summary");
    expect(parsedDigest.documents[0].snippet).toBe("Hosted Streamable HTTP MCP works cleanly.");

    // 10. Revoking API key blocks subsequent MCP calls
    const revokeRes = await app.request(`/api-keys/${key._id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer session-owner" },
    });
    expect(revokeRes.status).toBe(200);

    const afterRevokeRes = await mcpRpc(token, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/list",
      params: {},
    });
    expect(afterRevokeRes.status).toBe(401);
  });

  test("enforces subscription gating on /mcp, /document, and POST /api-keys while allowing key listing/revocation", async () => {
    setupDb();

    // Unsubscribed user cannot create a key or access /document
    const createRes = await app.request("/api-keys", {
      method: "POST",
      headers: {
        Authorization: "Bearer session-free",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Blocked" }),
    });
    expect(createRes.status).toBe(402);

    const docListRes = await app.request("/document", {
      headers: { Authorization: "Bearer session-free" },
    });
    expect(docListRes.status).toBe(402);

    // Pre-existing key for a now-canceled user is blocked on /mcp, but list & revoke still work
    const preExisting = await apiKeys.create({ userId: unsubscribedUserId, name: "Old Key" });
    const mcpRes = await mcpRpc(preExisting.token, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    });
    expect(mcpRes.status).toBe(402);

    const listKeysRes = await app.request("/api-keys", {
      headers: { Authorization: "Bearer session-free" },
    });
    expect(listKeysRes.status).toBe(200);
    const revokeRes = await app.request(`/api-keys/${preExisting.key._id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer session-free" },
    });
    expect(revokeRes.status).toBe(200);
  });

  test("account deletion removes documents and apiKeys, and revokeAllByUser invalidates all keys", async () => {
    const mockDb = setupDb();
    const created = await apiKeys.create({ userId: ownerId, name: "Key 1" });
    await mcpRpc(created.token, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "save_document",
        arguments: { title: "Private Note", body: "Secret content" },
      },
    });

    await apiKeys.revokeAllByUser(ownerId);
    const afterRevokeAll = await mcpRpc(created.token, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    });
    expect(afterRevokeAll.status).toBe(401);

    await users.remove(ownerId);
    expect(await mockDb.collections.documents.countDocuments({ userId: ownerId })).toBe(0);
    expect(await mockDb.collections.apiKeys.countDocuments({ userId: ownerId })).toBe(0);
  });

  test("supports private note sharing, digest scheduling, favorites, tags, and bulk delete", async () => {
    setupDb();

    const createRes = await app.request("/document", {
      method: "POST",
      headers: {
        Authorization: "Bearer session-owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Digest Note",
        body: "# Heading\n\nScheduled for later.",
        tags: ["planning"],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { _id: string };

    // Private share link works without auth and does not leak userId/privateShareKey
    const otherShareRes = await app.request(`/document/${created._id}/share`, {
      method: "POST",
      headers: { Authorization: "Bearer session-other" },
    });
    expect(otherShareRes.status).toBe(404);

    const shareRes = await app.request(`/document/${created._id}/share`, {
      method: "POST",
      headers: { Authorization: "Bearer session-owner" },
    });
    expect(shareRes.status).toBe(200);
    const { key } = (await shareRes.json()) as { key: string };
    expect(key.length).toBeGreaterThan(10);

    const sharedFetchRes = await app.request(`/document/shared/${created._id}/${key}`);
    expect(sharedFetchRes.status).toBe(200);
    const sharedDoc = (await sharedFetchRes.json()) as Record<string, unknown>;
    expect(sharedDoc.title).toBe("Digest Note");
    expect(sharedDoc.userId).toBeUndefined();
    expect(sharedDoc.privateShareKey).toBeUndefined();

    const wrongKeyRes = await app.request(`/document/shared/${created._id}/wrong-key`);
    expect(wrongKeyRes.status).toBe(404);

    // Schedule for future date: excluded from earlier digest, included once due, excluded once delivered
    const now = Date.now();
    const futureMs = now + 60 * 60 * 1000;
    const patchRes = await app.request(`/document/${created._id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer session-owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ favorite: true, scheduledFor: futureMs }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { favorite: boolean; scheduledFor: number };
    expect(patched.favorite).toBe(true);
    expect(patched.scheduledFor).toBe(futureMs);

    const beforeDue = await documents.listForDigest(ownerId, 0, now);
    expect(beforeDue).toHaveLength(0);

    const whenDue = await documents.listForDigest(ownerId, 0, futureMs);
    expect(whenDue).toHaveLength(1);
    expect(whenDue[0]._id).toBe(created._id);

    await documents.markDeliveredInDigest([created._id], futureMs);
    const afterDelivered = await documents.listForDigest(ownerId, futureMs, futureMs + 60_000);
    expect(afterDelivered).toHaveLength(0);

    // Tags endpoint returns tags used on notes
    const tagsRes = await app.request("/document/tags", {
      headers: { Authorization: "Bearer session-owner" },
    });
    expect(tagsRes.status).toBe(200);
    const noteTags = (await tagsRes.json()) as Array<{ name: string }>;
    expect(noteTags.map((t) => t.name)).toEqual(["planning"]);

    // Bulk schedule and bulk delete
    const bulkSchedRes = await app.request("/document/schedule", {
      method: "POST",
      headers: {
        Authorization: "Bearer session-owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ids: [created._id], scheduledFor: null }),
    });
    expect(bulkSchedRes.status).toBe(200);

    const bulkDelRes = await app.request("/document/bulk-delete", {
      method: "POST",
      headers: {
        Authorization: "Bearer session-owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ids: [created._id] }),
    });
    expect(bulkDelRes.status).toBe(200);
    expect((await bulkDelRes.json()) as { deleted: number }).toEqual({ deleted: 1 });

    // "next" schedule computes future digest time from user preferences
    const nextNoteRes = await app.request("/document", {
      method: "POST",
      headers: {
        Authorization: "Bearer session-owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Next Digest Note", body: "Content" }),
    });
    const nextNote = (await nextNoteRes.json()) as { _id: string };
    const nextSchedRes = await app.request(`/document/${nextNote._id}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer session-owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ scheduledFor: "next" }),
    });
    expect(nextSchedRes.status).toBe(200);
    const nextSchedDoc = (await nextSchedRes.json()) as { scheduledFor: number };
    expect(nextSchedDoc.scheduledFor).toBeGreaterThan(Date.now());

    // External link ending in /documents/<slug> is NOT misclassified as a Saved Note
    const mixedDigestHtml = buildDigestHtml(
      [],
      new Date(),
      "digest-2",
      "daily",
      [{ _id: "link1", url: "https://example.com/documents/roadmap", title: "Roadmap", createdAt: Date.now() }],
      [],
      [{ _id: nextNote._id, title: "Next Digest Note", snippet: "Content", createdAt: Date.now() }],
    );
    const parsedMixed = readDigestItems(mixedDigestHtml);
    expect(parsedMixed.links).toHaveLength(1);
    expect(parsedMixed.links[0].url).toBe("https://example.com/documents/roadmap");
    expect(parsedMixed.documents).toHaveLength(1);
    expect(parsedMixed.documents[0].id).toBe(nextNote._id);

    // Unsubscribed owner's shared note returns 404
    const freeNote = await documents.create({
      userId: unsubscribedUserId,
      title: "Canceled User Note",
      body: "Private",
      source: "web",
    });
    const freeKey = await documents.createPrivateShare(unsubscribedUserId, freeNote._id);
    expect(freeKey).toBeTruthy();
    const unsubSharedRes = await app.request(`/document/shared/${freeNote._id}/${freeKey}`);
    expect(unsubSharedRes.status).toBe(404);
  });
});
