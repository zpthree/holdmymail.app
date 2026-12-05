import { createMiddleware } from "hono/factory";
import { users } from "../db";
import {
  hasActiveSubscription,
  serializeSubscription,
} from "../billing/subscription";
import type { AuthEnv } from "./auth";

export const subscriptionMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const user = c.get("user") ?? (await users.getById(c.get("userId")));

  if (!user) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  if (!hasActiveSubscription(user)) {
    return c.json(
      {
        error: "An active subscription is required to access Hold My Mail.",
        code: "SUBSCRIPTION_REQUIRED",
        subscription: serializeSubscription(user),
      },
      402,
    );
  }

  await next();
});
