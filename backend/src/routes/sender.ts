import { sourceFavicon, downloadFavicon, FAVICON_DISCOVERY_BUDGET_MS } from "../sourceFavicon";
import { Hono } from "hono";
import { emails, senders } from "../db";
import { authMiddleware } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import { validTagNames, resolveTagNames, hydrateItem, hydrateItems } from "../tags";
import { rescheduleUndeliveredForUser } from "../inbound/ingest";
import { deliverDueEmails } from "../jobs/deliverDueEmails";

type Env = {
  Bindings: Pick<Bun.Server<unknown>, "timeout">;
  Variables: {
    userId: string;
  };
};

export const senderRoutes = new Hono<Env>();

senderRoutes.use("/:id/favicon", async (c, next) => {
  if (c.req.method !== "POST") return next();
  const ray = c.req.header("cf-ray") ?? "";
  const rayId = /^[a-f0-9]{16,32}-[a-z]{3}$/i.test(ray) ? ray : undefined;
  const started = Date.now();
  console.info("[favicon refresh] API received", { rayId });
  await next();
  console.info("[favicon refresh] API response", {
    rayId, status: c.res.status, elapsedMs: Date.now() - started,
  });
});

// Apply auth & subscription middleware to all sender routes
senderRoutes.use("*", authMiddleware);
senderRoutes.use("*", subscriptionMiddleware);

function validSenderInput(body: Record<string, unknown> | null): boolean {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  for (const field of ["name", "email", "color", "digestFrequency", "digestDay", "digestTime"]) {
    const value = body[field];
    if (value !== undefined && (typeof value !== "string" || value.length > 320)) return false;
  }
  if (body.faviconUrl !== undefined && body.faviconUrl !== "") {
    if (typeof body.faviconUrl !== "string" || body.faviconUrl.length > 2048) return false;
    try {
      const url = new URL(body.faviconUrl);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return false;
    } catch {
      return false;
    }
  }
  return body.tags === undefined || validTagNames(body.tags);
}

// POST /sender
senderRoutes.post("/", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  if (!validSenderInput(body)) return c.json({ error: "Invalid sender details" }, 400);
  const {
    email,
    name,
    color,
    tags = [],
    digestFrequency,
    digestDay,
    digestTime,
  } = body;

  if (!email || !name) {
    return c.json({ error: "Email and name required" }, 400);
  }

  // Resolve tag names to IDs
  const tagIds =
    tags.length > 0 ? await resolveTagNames(userId, tags) : undefined;

  const sender = await senders.create({
    userId,
    email,
    name,
    color,
    tagIds,
    faviconUrl: body.faviconUrl,
    digestFrequency,
    digestDay,
    digestTime,
  });

  return c.json(sender ? await hydrateItem(sender) : null, 201);
});

// GET /sender
senderRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const sendersList = await senders.listByUser(userId);
  return c.json(await hydrateItems(sendersList));
});

// GET /sender/:id
senderRoutes.get("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  try {
    const sender = await senders.getById(id);

    if (!sender || sender.userId !== userId) {
      return c.json({ error: "Sender not found" }, 404);
    }

    return c.json(await hydrateItem(sender));
  } catch {
    return c.json({ error: "Sender not found" }, 404);
  }
});

// Lazily populate legacy and inbound sources on their first avatar request.
senderRoutes.on(["GET", "POST"], "/:id/favicon", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const id = c.req.param("id");
  const userId = c.get("userId");
  const source = await senders.getFaviconSource(id, userId);
  if (!source) return c.json({ error: "Source not found" }, 404);
  const url = sourceFavicon(source.email, source.faviconUrl);
  if (!url) return c.json({ error: "No favicon URL for this source" }, 400);
  const cached = source.faviconCache;
  const refresh = c.req.method === "POST";
  if (
    !refresh &&
    cached?.url === url &&
    source.faviconUrl &&
    (cached.image || Date.now() - cached.timestamp < 86400000)
  ) {
    return c.json({ image: cached.image, faviconUrl: source.faviconUrl });
  }

  // Bun counts time awaiting remote sites as idle. Allow discovery plus time to save and reply.
  c.env?.timeout?.(c.req.raw, Math.ceil(FAVICON_DISCOVERY_BUDGET_MS / 1000) + 15);
  const downloaded = await downloadFavicon(url).catch(() => null);
  const image = downloaded?.image ?? null;
  const resolvedUrl = downloaded?.url ?? (source.faviconUrl?.trim() || url);
  if (image || cached?.url !== url || !cached.image || !source.faviconUrl) {
    const cacheImage = image ?? (cached?.url === url ? cached.image : null);
    if (!(await senders.saveFavicon(source, url, cacheImage, resolvedUrl))) {
      const latest = await senders.getFaviconSource(id, userId);
      if (
        latest?.faviconCache?.image &&
        latest.faviconCache.url === sourceFavicon(latest.email, latest.faviconUrl)
      ) {
        return c.json({ image: latest.faviconCache.image, faviconUrl: latest.faviconUrl });
      }
      return c.json({ error: "Source changed. Please retry." }, 409);
    }
  }
  if (refresh && !image) return c.json({ error: "Could not download the favicon." }, 422);
  return c.json({ image, faviconUrl: resolvedUrl });
});

// GET /sender/:id/emails - Subject/date summaries of mail from this sender
senderRoutes.get("/:id/emails", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  const sender = await senders.getById(id);
  if (!sender || sender.userId !== userId) {
    return c.json({ error: "Sender not found" }, 404);
  }

  return c.json(await emails.listSummariesBySender(userId, id, sender.email));
});

// PUT /sender/:id
senderRoutes.put("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  try {
    const existing = await senders.getById(id);

    if (!existing || existing.userId !== userId) {
      return c.json({ error: "Sender not found" }, 404);
    }

    const body = await c.req.json().catch(() => null);
    if (!validSenderInput(body)) return c.json({ error: "Invalid sender details" }, 400);

    // Resolve tag names to IDs if provided
    const tagIds = body.tags
      ? await resolveTagNames(userId, body.tags)
      : undefined;

    const sender = await senders.update(id, {
      email: body.email,
      name: body.name,
      color: body.color,
      faviconUrl: body.faviconUrl,
      tagIds,
      digestFrequency: body.digestFrequency,
      digestDay: body.digestDay,
      digestTime: body.digestTime,
    });

    const digestSettingsChanged =
      body.digestFrequency !== undefined ||
      body.digestDay !== undefined ||
      body.digestTime !== undefined;

    if (digestSettingsChanged) {
      try {
        await rescheduleUndeliveredForUser(userId);
        await deliverDueEmails();
      } catch (err) {
        console.error("[digest] deliver after sender settings save failed:", err);
      }
    }

    return c.json(sender ? await hydrateItem(sender) : null);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sender not found";
    return c.json({ error: message }, 404);
  }
});

// DELETE /sender/:id
senderRoutes.delete("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");

  try {
    const sender = await senders.getById(id);

    if (!sender || sender.userId !== userId) {
      return c.json({ error: "Sender not found" }, 404);
    }

    await senders.remove(id);
    return c.json({ message: "Sender deleted" });
  } catch {
    return c.json({ error: "Sender not found" }, 404);
  }
});
