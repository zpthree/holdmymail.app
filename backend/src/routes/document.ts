import { Hono } from "hono";
import { documents, tags } from "../db";
import {
  MAX_DOCUMENT_BODY_LENGTH,
  MAX_DOCUMENT_TITLE_LENGTH,
  toDocumentListItem,
  toPublicDocument,
} from "../db/documents";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import { computeScheduledFor } from "../inbound/ingest";
import { formatPageResponse, parsePagination } from "./http";
import {
  hydrateItem,
  hydrateItems,
  hydrateSortedTags,
  resolveTagNames,
  validTagNames,
} from "../tags";

export const documentRoutes = new Hono<AuthEnv>();

// GET /document/shared/:id/:key - Public read-only access to a privately shared note
documentRoutes.get("/shared/:id/:key", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const shared = await documents.getPrivateShare(c.req.param("id"), c.req.param("key"));
  if (!shared) {
    return c.json({ error: "Document not found" }, 404);
  }
  return c.json(shared);
});

documentRoutes.use("*", authMiddleware, subscriptionMiddleware);

function parseScheduledFor(
  raw: unknown,
  user?: { digestFrequency?: string; digestDay?: string; digestTime?: string; timezone?: string },
): { value: number | null } | { error: string } {
  if (raw === null || raw === "") return { value: null };
  if (raw === "next") {
    const nextMs = user ? computeScheduledFor(user, { ifPast: "next" }) : undefined;
    if (!nextMs) {
      return {
        error: "Set a digest schedule in account settings, or pick a specific date and time.",
      };
    }
    return { value: nextMs };
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return { value: Math.floor(raw) };
  }
  if (typeof raw === "string") {
    const ms = new Date(raw).getTime();
    if (!Number.isNaN(ms) && ms > 0) return { value: ms };
  }
  return { error: "Invalid scheduledFor date" };
}

export function validateDocumentInput(
  input: {
    title?: unknown;
    body?: unknown;
    tags?: unknown;
    scheduledFor?: unknown;
  },
  user?: { digestFrequency?: string; digestDay?: string; digestTime?: string; timezone?: string },
): { title: string; body: string; tags: string[]; scheduledFor?: number } | { error: string } {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > MAX_DOCUMENT_TITLE_LENGTH) {
    return { error: `Title is required (1-${MAX_DOCUMENT_TITLE_LENGTH} characters)` };
  }
  const body = typeof input.body === "string" ? input.body : "";
  if (!body.trim() || body.length > MAX_DOCUMENT_BODY_LENGTH) {
    return { error: `Body is required (max ${MAX_DOCUMENT_BODY_LENGTH} characters)` };
  }
  const rawTags = input.tags ?? [];
  if (!validTagNames(rawTags)) {
    return { error: "Invalid tags" };
  }
  let scheduledFor: number | undefined;
  if (input.scheduledFor !== undefined && input.scheduledFor !== null) {
    const parsed = parseScheduledFor(input.scheduledFor, user);
    if ("error" in parsed) {
      return { error: parsed.error };
    }
    scheduledFor = parsed.value ?? undefined;
  }
  return { title, body, tags: rawTags, ...(scheduledFor !== undefined ? { scheduledFor } : {}) };
}

export async function createDocumentForUser(
  userId: string,
  input: {
    title: string;
    body: string;
    tags?: string[];
    scheduledFor?: number;
    source: "mcp" | "web";
  },
) {
  const tagIds = input.tags?.length ? await resolveTagNames(userId, input.tags) : undefined;
  const doc = await documents.create({
    userId,
    title: input.title,
    body: input.body,
    tagIds,
    scheduledFor: input.scheduledFor,
    source: input.source,
  });
  return hydrateItem(toPublicDocument(doc));
}

// POST /document - Create a new Markdown document
documentRoutes.post("/", async (c) => {
  const userId = c.get("userId");
  const raw = await c.req.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return c.json({ error: "Invalid request body" }, 400);
  }
  const validated = validateDocumentInput(raw as Record<string, unknown>, c.get("user"));
  if ("error" in validated) {
    return c.json({ error: validated.error }, 400);
  }
  const created = await createDocumentForUser(userId, {
    ...validated,
    source: "web",
  });
  return c.json(created, 201);
});

// GET /document - List all documents for the current user (lightweight list items with snippets)
documentRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const tagNames = c.req.queries("tag");
  const tagIds = tagNames?.length
    ? await tags.findIdsByNames(userId, tagNames)
    : undefined;

  if (c.req.query("limit")) {
    const { limit, cursor } = parsePagination(c);
    const result = await documents.paginatedListByUser(userId, limit, cursor, {
      tagIds,
    });
    const listItems = result.page.map(toDocumentListItem);
    return c.json(formatPageResponse(result, await hydrateItems(listItems)));
  }

  const allDocs = await documents.listByUser(userId);
  const filtered = tagIds
    ? allDocs.filter((d) => d.tagIds?.some((id) => tagIds.includes(id)))
    : allDocs;
  const listItems = filtered.map(toDocumentListItem);
  return c.json(await hydrateItems(listItems));
});

// GET /document/tags - Tags used across the user's notes
documentRoutes.get("/tags", async (c) => {
  const userId = c.get("userId");
  const tagIds = await documents.distinctTagIds(userId);
  return c.json(await hydrateSortedTags(tagIds));
});

// POST /document/bulk-delete - Delete multiple notes owned by the current user
documentRoutes.post("/bulk-delete", async (c) => {
  const userId = c.get("userId");
  const raw = await c.req.json().catch(() => null);
  const ids = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>).ids : null;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 200 ||
    ids.some((id) => typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id))
  ) {
    return c.json({ error: "ids array is required" }, 400);
  }
  const deleted = await documents.bulkRemove(userId, ids);
  return c.json({ deleted });
});

// POST /document/schedule - Schedule or clear digest inclusion for one or more notes
documentRoutes.post("/schedule", async (c) => {
  const userId = c.get("userId");
  const raw = await c.req.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return c.json({ error: "Invalid request body" }, 400);
  }
  const { ids, scheduledFor } = raw as Record<string, unknown>;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 200 ||
    ids.some((id) => typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id))
  ) {
    return c.json({ error: "ids array is required" }, 400);
  }
  const parsed = parseScheduledFor(scheduledFor, c.get("user"));
  if ("error" in parsed) {
    return c.json({ error: parsed.error }, 400);
  }
  const updated = await documents.scheduleMany(userId, ids, parsed.value);
  return c.json({ updated, scheduledFor: parsed.value });
});

// POST /document/:id/share - Create/retrieve a private share key for a note
documentRoutes.post("/:id/share", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const key = await documents.createPrivateShare(c.get("userId"), c.req.param("id"));
  if (!key) {
    return c.json({ error: "Document not found" }, 404);
  }
  return c.json({ key });
});

// GET /document/:id - Get a single document
documentRoutes.get("/:id", async (c) => {
  const userId = c.get("userId");
  const doc = await documents.getById(c.req.param("id"));
  if (!doc || doc.userId !== userId) {
    return c.json({ error: "Document not found" }, 404);
  }
  return c.json(await hydrateItem(toPublicDocument(doc)));
});

// PATCH /document/:id - Update a document (tags, favorite, digest schedule, etc.)
documentRoutes.patch("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  const existing = await documents.getById(id);
  if (!existing || existing.userId !== userId) {
    return c.json({ error: "Document not found" }, 404);
  }

  const raw = await c.req.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return c.json({ error: "Invalid request body" }, 400);
  }
  const bodyObj = raw as Record<string, unknown>;
  const fields: {
    title?: string;
    body?: string;
    tagIds?: string[];
    favorite?: boolean;
    scheduledFor?: number | null;
  } = {};

  if (bodyObj.title !== undefined) {
    const title = typeof bodyObj.title === "string" ? bodyObj.title.trim() : "";
    if (!title || title.length > MAX_DOCUMENT_TITLE_LENGTH) {
      return c.json({ error: `Title must be 1-${MAX_DOCUMENT_TITLE_LENGTH} characters` }, 400);
    }
    fields.title = title;
  }
  if (bodyObj.body !== undefined) {
    const body = typeof bodyObj.body === "string" ? bodyObj.body : "";
    if (!body.trim() || body.length > MAX_DOCUMENT_BODY_LENGTH) {
      return c.json({ error: `Body is required (max ${MAX_DOCUMENT_BODY_LENGTH} characters)` }, 400);
    }
    fields.body = body;
  }
  if (bodyObj.tags !== undefined) {
    if (!validTagNames(bodyObj.tags)) {
      return c.json({ error: "Invalid tags" }, 400);
    }
    fields.tagIds = await resolveTagNames(userId, bodyObj.tags);
  }
  if (bodyObj.favorite !== undefined) {
    if (typeof bodyObj.favorite !== "boolean") {
      return c.json({ error: "favorite must be a boolean" }, 400);
    }
    fields.favorite = bodyObj.favorite;
  }
  if (bodyObj.scheduledFor !== undefined) {
    const parsed = parseScheduledFor(bodyObj.scheduledFor, c.get("user"));
    if ("error" in parsed) {
      return c.json({ error: parsed.error }, 400);
    }
    fields.scheduledFor = parsed.value;
  }

  const updated = await documents.update(id, userId, fields);
  if (!updated) {
    return c.json({ error: "Document not found" }, 404);
  }
  return c.json(await hydrateItem(toPublicDocument(updated)));
});

// DELETE /document/:id - Delete a document
documentRoutes.delete("/:id", async (c) => {
  const userId = c.get("userId");
  const deleted = await documents.remove(c.req.param("id"), userId);
  if (!deleted) {
    return c.json({ error: "Document not found" }, 404);
  }
  return c.json({ success: true });
});
