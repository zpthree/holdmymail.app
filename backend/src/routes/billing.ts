import { Hono } from "hono";
import { users } from "../db";
import { authMiddleware } from "../middleware/auth";
import {
  createCheckoutSession,
  createPortalSession,
  getPlanPrices,
  handleStripeWebhook,
  isStripeConfigured,
  syncCheckoutSession,
} from "../billing/stripe";
import { serializeSubscription } from "../billing/subscription";

type Env = {
  Variables: {
    userId: string;
  };
};

export const billingRoutes = new Hono<Env>();

// GET /billing/plans — Publicly available plan & pricing metadata
billingRoutes.get("/plans", async (c) => {
  const plans = await getPlanPrices();
  return c.json(plans);
});

// POST /billing/webhook — Stripe webhook handler (raw body required for signature check)
billingRoutes.post("/webhook", async (c) => {
  if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) {
    return c.json({ error: "Stripe webhook secret not configured" }, 503);
  }

  const signature = c.req.header("stripe-signature");
  if (!signature) {
    return c.json({ error: "Missing stripe-signature header" }, 400);
  }

  const rawBody = await c.req.text();

  try {
    const result = await handleStripeWebhook(rawBody, signature);
    return c.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Webhook error";
    const isSignatureError =
      err instanceof Error &&
      (err.name === "StripeSignatureVerificationError" ||
        message.toLowerCase().includes("signature"));
    console.error("[billing] Webhook processing failed:", message);
    return c.json({ error: message }, isSignatureError ? 400 : 500);
  }
});

// GET /billing/status — Current authenticated user's subscription state
billingRoutes.get("/status", authMiddleware, async (c) => {
  const user = await users.getById(c.get("userId"));
  if (!user) {
    return c.json({ error: "User not found" }, 404);
  }

  return c.json({
    configured: isStripeConfigured(),
    subscription: serializeSubscription(user),
  });
});

// POST /billing/checkout — Create a Stripe Checkout session for monthly or yearly plan
billingRoutes.post("/checkout", authMiddleware, async (c) => {
  if (!isStripeConfigured()) {
    return c.json({ error: "Billing is not configured yet" }, 503);
  }

  const user = await users.getById(c.get("userId"));
  if (!user) {
    return c.json({ error: "User not found" }, 404);
  }

  let interval: unknown;
  try {
    const body = await c.req.json();
    interval = body?.interval;
  } catch {
    return c.json({ error: "Invalid request body" }, 400);
  }

  if (interval !== "month" && interval !== "year") {
    return c.json(
      { error: 'interval must be either "month" or "year"' },
      400,
    );
  }

  try {
    const session = await createCheckoutSession(user, interval);
    return c.json(session);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to start checkout";
    const status = message.includes("already have a subscription") ? 409 : 400;
    return c.json({ error: message }, status);
  }
});

// POST /billing/portal — Create a Stripe Customer Portal session
billingRoutes.post("/portal", authMiddleware, async (c) => {
  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return c.json({ error: "Billing is not configured yet" }, 503);
  }

  const user = await users.getById(c.get("userId"));
  if (!user) {
    return c.json({ error: "User not found" }, 404);
  }

  let returnPath: string | undefined;
  try {
    const body = await c.req.json();
    if (typeof body?.returnPath === "string") {
      returnPath = body.returnPath;
    }
  } catch {
    // Empty body is fine
  }

  try {
    const session = await createPortalSession(user, returnPath);
    return c.json(session);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to open billing portal";
    return c.json({ error: message }, 400);
  }
});

// POST /billing/sync — Reconcile subscription state immediately after Checkout or Portal return
billingRoutes.post("/sync", authMiddleware, async (c) => {
  const user = await users.getById(c.get("userId"));
  if (!user) {
    return c.json({ error: "User not found" }, 404);
  }

  let sessionId: string | undefined;
  try {
    const body = await c.req.json();
    if (typeof body?.sessionId === "string" && body.sessionId.trim()) {
      sessionId = body.sessionId.trim();
    }
  } catch {
    // Empty body is fine
  }

  try {
    const updatedUser = await syncCheckoutSession(user, sessionId);
    return c.json({
      subscription: serializeSubscription(updatedUser),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sync subscription";
    return c.json({ error: message }, 400);
  }
});
