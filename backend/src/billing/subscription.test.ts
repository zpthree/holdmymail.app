import { describe, expect, test, afterEach } from "bun:test";
import {
  getTrialDays,
  hasActiveSubscription,
  serializeSubscription,
} from "./subscription";
import { billingRoutes } from "../routes/billing";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env.ADMIN_USERNAMES = originalEnv.ADMIN_USERNAMES ?? "";
  process.env.ADMIN_EMAILS = originalEnv.ADMIN_EMAILS ?? "";
  process.env.STRIPE_SECRET_KEY = originalEnv.STRIPE_SECRET_KEY ?? "";
  process.env.STRIPE_WEBHOOK_SECRET = originalEnv.STRIPE_WEBHOOK_SECRET ?? "";
  process.env.STRIPE_PRICE_MONTHLY_ID =
    originalEnv.STRIPE_PRICE_MONTHLY_ID ?? "";
  process.env.STRIPE_PRICE_YEARLY_ID = originalEnv.STRIPE_PRICE_YEARLY_ID ?? "";
  process.env.STRIPE_TRIAL_DAYS = originalEnv.STRIPE_TRIAL_DAYS ?? "";
});

describe("subscription access logic", () => {
  test("grants access for active and trialing statuses", () => {
    expect(
      hasActiveSubscription({
        username: "alice",
        email: "alice@example.com",
        subscriptionStatus: "active",
      }),
    ).toBe(true);

    expect(
      hasActiveSubscription({
        username: "alice",
        email: "alice@example.com",
        subscriptionStatus: "trialing",
      }),
    ).toBe(true);
  });

  test("denies access for missing, canceled, past_due, or unpaid statuses", () => {
    for (const status of [
      undefined,
      "none",
      "canceled",
      "past_due",
      "unpaid",
      "incomplete",
      "incomplete_expired",
      "paused",
    ] as const) {
      expect(
        hasActiveSubscription({
          username: "bob",
          email: "bob@example.com",
          subscriptionStatus: status,
        }),
      ).toBe(false);
    }
  });

  test("allows admin users to bypass subscription checks", () => {
    process.env.ADMIN_USERNAMES = "zach";
    expect(
      hasActiveSubscription({
        username: "zach",
        email: "zach@example.com",
        subscriptionStatus: "none",
      }),
    ).toBe(true);

    const serialized = serializeSubscription({
      username: "zach",
      email: "zach@example.com",
    });
    expect(serialized.hasAccess).toBe(true);
    expect(serialized.isAdminBypass).toBe(true);
    expect(serialized.status).toBe("none");
  });

  test("tracks trial eligibility and trial days", () => {
    process.env.STRIPE_TRIAL_DAYS = "";
    expect(getTrialDays()).toBe(14);

    const firstTime = serializeSubscription({
      username: "newuser",
      email: "new@example.com",
    });
    expect(firstTime.trialEligible).toBe(true);
    expect(firstTime.hasAccess).toBe(false);

    const returning = serializeSubscription({
      username: "olduser",
      email: "old@example.com",
      subscriptionStatus: "canceled",
      hasHadTrial: true,
      stripeCustomerId: "cus_123",
    });
    expect(returning.trialEligible).toBe(false);
    expect(returning.hasCustomer).toBe(true);
    expect(returning.hasAccess).toBe(false);

    process.env.STRIPE_TRIAL_DAYS = "0";
    expect(getTrialDays()).toBe(0);
    expect(
      serializeSubscription({
        username: "notrial",
        email: "notrial@example.com",
      }).trialEligible,
    ).toBe(false);
  });
});

describe("billing HTTP routes", () => {
  test("GET /plans reports unconfigured cleanly when Stripe env vars are absent", async () => {
    process.env.STRIPE_SECRET_KEY = "";
    process.env.STRIPE_PRICE_MONTHLY_ID = "";
    process.env.STRIPE_PRICE_YEARLY_ID = "";

    const res = await billingRoutes.request("/plans");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      configured: false,
      trialDays: 14,
      plans: { monthly: null, yearly: null },
    });
  });

  test("POST /webhook rejects missing secret and missing/invalid signatures", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = "";
    const resUnconfigured = await billingRoutes.request("/webhook", {
      method: "POST",
      body: "{}",
    });
    expect(resUnconfigured.status).toBe(503);

    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";

    const resNoSig = await billingRoutes.request("/webhook", {
      method: "POST",
      body: "{}",
    });
    expect(resNoSig.status).toBe(400);

    const resBadSig = await billingRoutes.request("/webhook", {
      method: "POST",
      headers: { "stripe-signature": "t=123,v1=bad" },
      body: "{}",
    });
    expect(resBadSig.status).toBe(400);
  });

  test("authenticated billing routes require Authorization header", async () => {
    const statusRes = await billingRoutes.request("/status");
    expect(statusRes.status).toBe(401);

    const checkoutRes = await billingRoutes.request("/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ interval: "month" }),
    });
    expect(checkoutRes.status).toBe(401);

    const portalRes = await billingRoutes.request("/portal", {
      method: "POST",
    });
    expect(portalRes.status).toBe(401);

    const syncRes = await billingRoutes.request("/sync", {
      method: "POST",
    });
    expect(syncRes.status).toBe(401);
  });
});
