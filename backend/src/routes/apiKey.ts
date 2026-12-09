import { Hono } from "hono";
import { apiKeys } from "../db";
import { authMiddleware, type AuthEnv } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";

export const apiKeyRoutes = new Hono<AuthEnv>();

apiKeyRoutes.use("*", authMiddleware);

const MAX_KEYS_PER_USER = 20;

// GET /api-keys - List active API keys for the current user
apiKeyRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const list = await apiKeys.listByUser(userId);
  return c.json(list);
});

// POST /api-keys - Create a new revocable API key (plaintext token returned once)
apiKeyRoutes.post("/", subscriptionMiddleware, async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "Invalid request body" }, 400);
  }
  const rawName = (body as Record<string, unknown>).name;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name || name.length > 80) {
    return c.json({ error: "A key name (1-80 characters) is required" }, 400);
  }

  const existing = await apiKeys.listByUser(userId);
  if (existing.length >= MAX_KEYS_PER_USER) {
    return c.json({ error: `Maximum of ${MAX_KEYS_PER_USER} active API keys reached` }, 400);
  }

  const created = await apiKeys.create({
    userId,
    name,
    scopes: ["mcp:write"],
  });

  return c.json(created, 201);
});

// DELETE /api-keys/:id - Revoke an API key
apiKeyRoutes.delete("/:id", async (c) => {
  const userId = c.get("userId");
  const id = c.req.param("id");
  const revoked = await apiKeys.revoke(id, userId);
  if (!revoked) {
    return c.json({ error: "API key not found" }, 404);
  }
  return c.json({ success: true });
});
