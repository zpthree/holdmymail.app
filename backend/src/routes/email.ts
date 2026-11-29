import { Hono } from "hono";
import { emails } from "../db";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import { sanitizeEmailHtml } from "../emails/sanitizeEmailHtml";

type Env = {
  Variables: {
    userId: string;
  };
};

export const emailRoutes = new Hono<Env>();

emailRoutes.use("*", authMiddleware);
emailRoutes.use("*", subscriptionMiddleware);

emailRoutes.post("/", async (c) => {
  const userId = c.get("userId");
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
  } = await c.req.json();

  if (!subject || !fromEmail) {
    return c.json({ error: "subject and fromEmail required" }, 400);
  }

  const sanitizedHtmlBody = htmlBody ? sanitizeEmailHtml(htmlBody) : "";

  const email = await emails.create({
    userId,
    senderId,
    fromEmail,
    fromName: fromName || "",
    to: to || "",
    subject,
    textBody: textBody || "",
    htmlBody: sanitizedHtmlBody,
    date: date || new Date().toISOString(),
    messageId: messageId || crypto.randomUUID(),
  });

  return c.json(email, 201);
});

emailRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const limitParam = c.req.query("limit");

  if (limitParam) {
    const numItems = Math.min(parseInt(limitParam) || 25, 100);
    const cursor = c.req.query("cursor") || null;
    const result = await emails.paginatedListByUser(userId, numItems, cursor);
    return c.json({
      items: result.page,
      cursor: result.continueCursor,
      hasMore: !result.isDone,
    });
  }

  return c.json(await emails.listByUser(userId));
});

emailRoutes.get("/unread-count", async (c) => {
  const userId = c.get("userId");
  const count = await emails.countUnread(userId);
  return c.json({ count });
});

emailRoutes.post("/schedule", async (c) => {
  const userId = c.get("userId");
  const { emailIds, scheduledFor } = await c.req.json();

  if (!emailIds || !scheduledFor) {
    return c.json({ error: "emailIds and scheduledFor required" }, 400);
  }

  const scheduledDate = new Date(scheduledFor).getTime();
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

  const etag = `W/"${email._id}-${email.read ? 1 : 0}-${email.delivered ? 1 : 0}-${email.scheduledFor ?? 0}"`;
  c.header("ETag", etag);
  c.header("Cache-Control", "private, no-cache");

  if (c.req.header("If-None-Match") === etag) {
    return c.body(null, 304);
  }

  return c.json(email);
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
  const { ids } = await c.req.json();

  if (!ids || !Array.isArray(ids) || ids.length === 0) {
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
