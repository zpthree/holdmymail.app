import { createMiddleware } from "hono/factory";
import { isAdminUser } from "../admin";
import { apiKeys, users } from "../db";
import type { Serialized } from "../db/mongo";
import type { UserDoc } from "../db/types";

export type AuthEnv = {
  Variables: {
    userId: string;
    user: Serialized<UserDoc>;
    authToken: string;
  };
};

export function extractBearerToken(header?: string): string | null {
  if (!header) return null;
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

export const authMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const token = extractBearerToken(c.req.header("Authorization"));
  if (!token) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const authToken = await users.getToken(token);

  if (!authToken) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  if (authToken.expiresAt < Date.now()) {
    await users.deleteToken(token);
    return c.json({ error: "Token expired" }, 401);
  }

  const user = await users.getById(authToken.userId);
  if (!user) {
    await users.deleteToken(token);
    return c.json({ error: "Unauthorized" }, 401);
  }
  if ((authToken.credentialVersion ?? 0) !== (user.credentialVersion ?? 0)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  c.set("userId", authToken.userId);
  c.set("user", user);
  c.set("authToken", token);
  await next();
});

export const adminMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const user = c.get("user") ?? (await users.getById(c.get("userId")));
  if (!isAdminUser(user)) {
    return c.json({ error: "Forbidden" }, 403);
  }
  await next();
});

export const mcpAuthMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const token = extractBearerToken(c.req.header("Authorization"));
  if (!token) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const key = await apiKeys.findActiveByToken(token);
  if (!key || !key.scopes.includes("mcp:write")) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const user = await users.getById(key.userId);
  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  void apiKeys.touchLastUsed(key._id).catch(() => {});

  c.set("userId", key.userId);
  c.set("user", user);
  c.set("authToken", token);
  await next();
});
