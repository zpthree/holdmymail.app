import { createMiddleware } from "hono/factory";
import { users } from "../db";

type Env = {
  Variables: {
    userId: string;
  };
};

export const authMiddleware = createMiddleware<Env>(async (c, next) => {
  const authHeader = c.req.header("Authorization");
  const match = authHeader?.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const token = match[1];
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
  await next();
});
