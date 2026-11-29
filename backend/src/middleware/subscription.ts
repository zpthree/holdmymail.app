import { createMiddleware } from "hono/factory";
import { users } from "../db";
import {
  hasActiveSubscription,
  serializeSubscription,
} from "../billing/subscription";

type Env = {
  Variables: {
    userId: string;
  };
};

export const subscriptionMiddleware = createMiddleware<Env>(async (c, next) => {
  const userId = c.get("userId");
  const user = await users.getById(userId);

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
