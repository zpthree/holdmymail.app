import { isDuplicateKey } from "../db/mongo";
import { Hono } from "hono";
import { emails, senders, tags } from "../db";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import { sanitizeEmailHtml } from "../emails/sanitizeEmailHtml";
import { hydrateTags, type HydratedTag } from "../tags";

type Env = {
  Variables: {
    userId: string;
  };
};

async function hydrateEmailsWithTags<
  T extends { senderId?: string; fromEmail: string },
>(userId: string, items: T[]) {
  if (items.length === 0) return [];

  const senderIds = [
    ...new Set(items.map((e) => e.senderId).filter((id): id is string => !!id)),
  ];
  const fromEmails = [
    ...new Set(items.map((e) => e.fromEmail).filter(Boolean)),
  ];

  const matchedSenders = await senders.findForEmails(
    userId,
    senderIds,
    fromEmails,
  );
  const byId = new Map(matchedSenders.map((s) => [s._id, s]));
  const byEmail = new Map(matchedSenders.map((s) => [s.email, s]));

  const allTagIds = [
    ...new Set(matchedSenders.flatMap((s) => s.tagIds ?? [])),
  ];
  const hydrated = allTagIds.length > 0 ? await hydrateTags(allTagIds) : [];
  const tagById = new Map(hydrated.map((t) => [t._id, t]));

  return items.map((email) => {
    const sender =
      (email.senderId ? byId.get(email.senderId) : undefined) ??
      byEmail.get(email.fromEmail);
    const emailTags = (sender?.tagIds ?? [])
      .map((id) => tagById.get(id))
      .filter((t): t is HydratedTag => t !== undefined);
    return {
      ...email,
      tags: emailTags,
      source: sender ? { id: sender._id, name: sender.name, color: sender.color, email: sender.email, faviconUrl: sender.faviconUrl } : null,
    };
  });
}

async function resolveEmailTagFilter(
  userId: string,
  tagNames: string[] | undefined,
): Promise<{ empty: true } | { empty: false; filter: Record<string, unknown> }> {
  if (!tagNames?.length) return { empty: false, filter: {} };

  const tagIds = await tags.findIdsByNames(userId, tagNames);
  if (tagIds.length === 0) return { empty: true };

  const matchedSenders = await senders.findByUserAndTagIds(userId, tagIds);
  if (matchedSenders.length === 0) return { empty: true };

  const senderIds = matchedSenders.map((s) => s._id);
  const senderEmails = matchedSenders.map((s) => s.email).filter(Boolean);
  const orConditions: Record<string, unknown>[] = [
    { senderId: { $in: senderIds } },
  ];
  if (senderEmails.length > 0) {
    orConditions.push({ fromEmail: { $in: senderEmails } });
  }

  return { empty: false, filter: { $or: orConditions } };
}

export const emailRoutes = new Hono<Env>();

emailRoutes.use("*", authMiddleware);
emailRoutes.use("*", subscriptionMiddleware);

emailRoutes.post("/", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return c.json({ error: "Invalid request body" }, 400);
  }
  const {
    senderId,
    fromEmail,
    fromName,
    to,
    subject,
    textBody,
    htmlBody,
    date,
    messageId,
  } = body as Record<string, unknown>;

  if (typeof subject !== "string" || !subject || typeof fromEmail !== "string" || !fromEmail) {
    return c.json({ error: "subject and fromEmail required" }, 400);
  }

  let validatedSenderId: string | undefined;
  if (senderId !== undefined && senderId !== null && senderId !== "") {
    if (typeof senderId !== "string") {
      return c.json({ error: "Invalid senderId" }, 400);
    }
    const sender = await senders.getById(senderId);
    if (!sender || sender.userId !== userId) {
      return c.json({ error: "Sender not found" }, 404);
    }
    validatedSenderId = sender._id;
  }

  const sanitizedHtmlBody =
    typeof htmlBody === "string" && htmlBody ? sanitizeEmailHtml(htmlBody) : "";

  try {
    const email = await emails.create({
      userId,
      senderId: validatedSenderId,
      fromEmail,
      fromName: typeof fromName === "string" ? fromName : "",
      to: typeof to === "string" ? to : "",
      subject,
      textBody: typeof textBody === "string" ? textBody : "",
      htmlBody: sanitizedHtmlBody,
      date: typeof date === "string" && date ? date : new Date().toISOString(),
      messageId:
        typeof messageId === "string" && messageId
          ? messageId
          : crypto.randomUUID(),
    });

    return c.json(email, 201);
  } catch (err) {
    if (isDuplicateKey(err)) {
      return c.json({ error: "Message already exists" }, 409);
    }
    throw err;
  }
});

// GET /email - List emails for the user
// Optional `?tag=name` (repeatable) filters to emails whose sender has any of those tags.
emailRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const limitParam = c.req.query("limit");
  const tagFilter = await resolveEmailTagFilter(userId, c.req.queries("tag"));

  if (limitParam) {
    if (tagFilter.empty) {
      return c.json({ items: [], cursor: "", hasMore: false });
    }
    const numItems = Math.max(1, Math.min(parseInt(limitParam, 10) || 25, 100));
    const cursor = c.req.query("cursor") || null;
    const result = await emails.paginatedListByUser(
      userId,
      numItems,
      cursor,
      tagFilter.filter,
    );
    return c.json({
      items: await hydrateEmailsWithTags(userId, result.page),
      cursor: result.continueCursor,
      hasMore: !result.isDone,
    });
  }

  if (tagFilter.empty) {
    return c.json([]);
  }

  const allEmails = await emails.listByUser(userId, tagFilter.filter);
  return c.json(await hydrateEmailsWithTags(userId, allEmails));
});

// GET /email/tags - Tags used across the user's email sources
emailRoutes.get("/tags", async (c) => {
  const userId = c.get("userId");
  const tagIds = await senders.distinctTagIds(userId);
  const used = await hydrateTags(tagIds);
  return c.json(used.sort((a, b) => a.name.localeCompare(b.name)));
});

emailRoutes.get("/unread-count", async (c) => {
  const userId = c.get("userId");
  const count = await emails.countUnread(userId);
  return c.json({ count });
});

emailRoutes.post("/schedule", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  const emailIds = body?.emailIds;
  const scheduledFor = body?.scheduledFor;

  if (
    !Array.isArray(emailIds) ||
    emailIds.length === 0 ||
    !emailIds.every((id: unknown): id is string => typeof id === "string") ||
    typeof scheduledFor !== "string" ||
    !scheduledFor
  ) {
    return c.json({ error: "emailIds and scheduledFor required" }, 400);
  }

  const scheduledDate = new Date(scheduledFor).getTime();
  if (!Number.isFinite(scheduledDate)) {
    return c.json({ error: "Invalid scheduledFor date" }, 400);
  }
  const updated = await emails.schedule(emailIds, scheduledDate, userId);

  return c.json({ scheduled: updated.length, emails: updated });
});

emailRoutes.get("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  const email = await emails.getById(id);

  if (!email || email.userId !== userId) {
    return c.json({ error: "Email not found" }, 404);
  }

  const [hydrated] = await hydrateEmailsWithTags(userId, [email]);
  const metadataHash = Bun.hash(JSON.stringify([hydrated.tags, hydrated.source])).toString(16);
  const etag = `W/"${email._id}-${email.read ? 1 : 0}-${email.delivered ? 1 : 0}-${email.scheduledFor ?? 0}-${metadataHash}"`;
  c.header("ETag", etag);
  c.header("Cache-Control", "private, no-cache");

  if (c.req.header("If-None-Match") === etag) {
    return c.body(null, 304);
  }

  return c.json(hydrated);
});

emailRoutes.patch("/:id/read", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  if (!(await emails.markRead(id, userId))) {
    return c.json({ error: "Email not found" }, 404);
  }

  return c.json({ _id: id, read: true });
});

emailRoutes.patch("/:id/unread", async (c) => {
  const id = c.req.param("id");
  if (!(await emails.markUnread(id, c.get("userId")))) {
    return c.json({ error: "Email not found" }, 404);
  }
  return c.json({ _id: id, read: false });
});

emailRoutes.delete("/bulk", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  const ids = body?.ids;

  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > 200 ||
    !ids.every((id: unknown): id is string => typeof id === "string")
  ) {
    return c.json({ error: "ids array is required" }, 400);
  }

  const deleted = await emails.removeMany(ids, userId);

  return c.json({ deleted });
});

emailRoutes.delete("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  const email = await emails.getById(id);

  if (!email || email.userId !== userId) {
    return c.json({ error: "Email not found" }, 404);
  }

  await emails.remove(id);
  return c.json({ message: "Email deleted" });
});
