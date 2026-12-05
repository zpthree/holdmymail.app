import Stripe from "stripe";
import { frontendUrl } from "../config";
import { users } from "../db";
import type { Serialized } from "../db/mongo";
import type {
  BillingInterval,
  SubscriptionStatus,
  UserDoc,
} from "../db/types";
import { getTrialDays } from "./subscription";

let stripeClient: Stripe | null = null;
let cachedSecretKey: string | null = null;

export interface PlanPriceInfo {
  interval: BillingInterval;
  priceId: string;
  unitAmount: number;
  currency: string;
  productName: string;
}

export interface BillingPlansResult {
  configured: boolean;
  trialDays: number;
  plans: {
    monthly: PlanPriceInfo | null;
    yearly: PlanPriceInfo | null;
  };
}

let plansCache: { data: BillingPlansResult; expiresAt: number } | null = null;
const PLANS_CACHE_TTL_MS = 5 * 60 * 1000;

export function getStripePriceId(interval: BillingInterval): string | null {
  const raw =
    interval === "month"
      ? process.env.STRIPE_PRICE_MONTHLY_ID
      : process.env.STRIPE_PRICE_YEARLY_ID;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

export function isStripeConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() &&
      (getStripePriceId("month") || getStripePriceId("year")),
  );
}

export function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("Stripe is not configured (missing STRIPE_SECRET_KEY)");
  }
  if (!stripeClient || cachedSecretKey !== secretKey) {
    stripeClient = new Stripe(secretKey);
    cachedSecretKey = secretKey;
  }
  return stripeClient;
}

function getStringId(
  ref: string | { id: string } | null | undefined,
): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

function normalizeStatus(status: string): SubscriptionStatus {
  switch (status) {
    case "trialing":
    case "active":
    case "past_due":
    case "canceled":
    case "unpaid":
    case "incomplete":
    case "incomplete_expired":
    case "paused":
      return status;
    default:
      return "none";
  }
}

function extractInterval(
  sub: Stripe.Subscription,
  priceId: string | null,
): BillingInterval | null {
  const itemInterval = sub.items?.data?.[0]?.price?.recurring?.interval;
  if (itemInterval === "month") return "month";
  if (itemInterval === "year") return "year";
  if (priceId && priceId === getStripePriceId("month")) return "month";
  if (priceId && priceId === getStripePriceId("year")) return "year";
  return null;
}

function extractCurrentPeriodEndMs(sub: Stripe.Subscription): number | null {
  const itemPeriodEnd = sub.items?.data?.[0]?.current_period_end;
  if (typeof itemPeriodEnd === "number") return itemPeriodEnd * 1000;
  const legacyPeriodEnd = (
    sub as unknown as { current_period_end?: number }
  ).current_period_end;
  if (typeof legacyPeriodEnd === "number") return legacyPeriodEnd * 1000;
  return null;
}

async function fetchPlanPrice(
  stripe: Stripe,
  interval: BillingInterval,
  priceId: string | null,
): Promise<PlanPriceInfo | null> {
  if (!priceId) return null;
  try {
    const price = await stripe.prices.retrieve(priceId, {
      expand: ["product"],
    });
    if (price.unit_amount === null || !price.active) return null;
    const product =
      typeof price.product === "object" &&
      price.product !== null &&
      "name" in price.product
        ? price.product.name
        : "Hold My Mail";
    return {
      interval,
      priceId: price.id,
      unitAmount: price.unit_amount,
      currency: price.currency,
      productName: product,
    };
  } catch (err) {
    console.error(
      `[billing] Failed to retrieve Stripe price ${priceId} (${interval}):`,
      err,
    );
    return null;
  }
}

export async function getPlanPrices(): Promise<BillingPlansResult> {
  const trialDays = getTrialDays();
  if (!isStripeConfigured()) {
    return {
      configured: false,
      trialDays,
      plans: { monthly: null, yearly: null },
    };
  }

  if (plansCache && plansCache.expiresAt > Date.now()) {
    return plansCache.data;
  }

  const stripe = getStripe();
  const [monthly, yearly] = await Promise.all([
    fetchPlanPrice(stripe, "month", getStripePriceId("month")),
    fetchPlanPrice(stripe, "year", getStripePriceId("year")),
  ]);

  const data: BillingPlansResult = {
    configured: Boolean(monthly || yearly),
    trialDays,
    plans: { monthly, yearly },
  };

  if (monthly || yearly) {
    plansCache = { data, expiresAt: Date.now() + PLANS_CACHE_TTL_MS };
  }
  return data;
}

export async function ensureStripeCustomer(
  user: Serialized<UserDoc>,
): Promise<string> {
  if (user.stripeCustomerId) {
    return user.stripeCustomerId;
  }

  const stripe = getStripe();
  const customer = await stripe.customers.create({
    email: user.email,
    name: user.username,
    metadata: {
      userId: user._id,
      username: user.username,
    },
  });

  await users.updateSubscription(user._id, {
    stripeCustomerId: customer.id,
  });

  return customer.id;
}

async function resolveUserForSubscription(
  sub: Stripe.Subscription,
  fallbackUserId?: string,
): Promise<Serialized<UserDoc> | null> {
  const metaUserId = sub.metadata?.userId || fallbackUserId;
  if (metaUserId) {
    const byId = await users.getById(metaUserId);
    if (byId) return byId;
  }

  const bySub = await users.getByStripeSubscriptionId(sub.id);
  if (bySub) return bySub;

  const customerId = getStringId(sub.customer);
  if (customerId) {
    const byCustomer = await users.getByStripeCustomerId(customerId);
    if (byCustomer) return byCustomer;
  }

  return null;
}

async function reconcileSubscription(
  subId: string,
  initialUser: Serialized<UserDoc>,
): Promise<Serialized<UserDoc> | null> {
  // Read Stripe after observing the database revision. A concurrent commit forces
  // a fresh Stripe read, so a delayed response cannot overwrite newer state.
  const stripe = getStripe();
  let user: Serialized<UserDoc> | null = initialUser;
  for (let attempt = 0; attempt < 3; attempt++) {
    const latest = await stripe.subscriptions.retrieve(subId);
    const updated = await applySubscriptionSnapshot(latest, user);
    if (updated) return updated;
    user = await users.getById(user._id);
    if (!user) return null;
  }
  throw new Error("Subscription changed during reconciliation. Please retry.");
}

export async function syncSubscriptionById(
  subId: string,
  fallbackUserId?: string,
): Promise<Serialized<UserDoc> | null> {
  let user: Serialized<UserDoc> | null = null;
  if (fallbackUserId) {
    user = await users.getById(fallbackUserId);
  }
  if (!user) {
    user = await users.getByStripeSubscriptionId(subId);
  }
  if (!user) {
    const fetched = await getStripe().subscriptions.retrieve(subId);
    user = await resolveUserForSubscription(fetched, fallbackUserId);
  }
  if (!user) {
    console.warn(
      `[billing] Could not resolve user for Stripe subscription ${subId}`,
    );
    return null;
  }
  return reconcileSubscription(subId, user);
}

export async function syncSubscriptionObject(
  sub: Stripe.Subscription,
  fallbackUserId?: string,
): Promise<Serialized<UserDoc> | null> {
  const user = await resolveUserForSubscription(sub, fallbackUserId);
  if (!user) {
    console.warn(
      `[billing] Could not resolve user for Stripe subscription ${sub.id}`,
    );
    return null;
  }

  return reconcileSubscription(sub.id, user);
}

const STATUS_PRIORITY: Record<string, number> = {
  active: 5,
  trialing: 4,
  past_due: 3,
  unpaid: 2,
  paused: 2,
  incomplete: 1,
  canceled: 0,
  incomplete_expired: 0,
};

function compareSubscriptionsByPriority(
  a: { status: string; created: number },
  b: { status: string; created: number },
): number {
  const prioDiff =
    (STATUS_PRIORITY[b.status] ?? 0) - (STATUS_PRIORITY[a.status] ?? 0);
  if (prioDiff !== 0) return prioDiff;
  return b.created - a.created;
}

function isStripeNotFound(err: unknown): boolean {
  if (
    err instanceof Stripe.errors.StripeInvalidRequestError &&
    err.code === "resource_missing"
  ) {
    return true;
  }
  return (
    typeof err === "object" &&
    err !== null &&
    "statusCode" in err &&
    (err as { statusCode?: number }).statusCode === 404
  );
}

async function applySubscriptionSnapshot(sub: Stripe.Subscription, user: Serialized<UserDoc>) {
  const customerId = getStringId(sub.customer) || user.stripeCustomerId;
  const priceId = sub.items?.data?.[0]?.price?.id ?? null;
  const interval = extractInterval(sub, priceId);
  const status = normalizeStatus(sub.status);
  const currentPeriodEnd = extractCurrentPeriodEndMs(sub);
  const trialEnd = typeof sub.trial_end === "number" ? sub.trial_end * 1000 : null;
  const hasHadTrial =
    Boolean(user.hasHadTrial) ||
    status === "trialing" ||
    status === "active" ||
    trialEnd !== null;

  // If this webhook/sync is for a different subscription than what MongoDB records,
  // verify the stored subscription in Stripe before replacing it so lower-priority or
  // older snapshots (e.g. a concurrent trialing/canceled sub) cannot overwrite active state.
  // Propagate transient Stripe errors so webhooks retry instead of overwriting active state.
  if (user.stripeSubscriptionId && user.stripeSubscriptionId !== sub.id) {
    let storedSub: Stripe.Subscription | null = null;
    try {
      storedSub = await getStripe().subscriptions.retrieve(
        user.stripeSubscriptionId,
      );
    } catch (err) {
      if (!isStripeNotFound(err)) {
        throw err;
      }
    }
    if (storedSub && compareSubscriptionsByPriority(storedSub, { status, created: sub.created }) <= 0) {
      return user;
    }
  }

  return users.updateSubscription(user._id, {
    ...(customerId ? { stripeCustomerId: customerId } : {}),
    stripeSubscriptionId: sub.id,
    stripePriceId: priceId,
    subscriptionStatus: status,
    subscriptionInterval: interval,
    subscriptionCurrentPeriodEnd: currentPeriodEnd,
    subscriptionTrialEnd: trialEnd,
    subscriptionCancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    hasHadTrial,
  }, user.subscriptionRevision ?? 0);
}

export async function syncCustomerSubscriptions(
  user: Serialized<UserDoc>,
): Promise<Serialized<UserDoc>> {
  if (!user.stripeCustomerId || !process.env.STRIPE_SECRET_KEY?.trim()) {
    return user;
  }

  const stripe = getStripe();
  const list = await stripe.subscriptions.list({
    customer: user.stripeCustomerId,
    status: "all",
    limit: 10,
  });

  if (list.data.length === 0) {
    return user;
  }

  const sorted = [...list.data].sort(compareSubscriptionsByPriority);

  const updated = await syncSubscriptionObject(sorted[0], user._id);
  return updated ?? user;
}

export async function createCheckoutSession(
  user: Serialized<UserDoc>,
  interval: BillingInterval,
  flow: "signup" | "billing" = "billing",
): Promise<{ url: string }> {
  const priceId = getStripePriceId(interval);
  if (!priceId) {
    throw new Error(
      `The ${interval === "month" ? "monthly" : "yearly"} plan is not configured.`,
    );
  }

  const stripe = getStripe();
  const customerId = await ensureStripeCustomer(user);

  // Guard against creating duplicate active subscriptions
  const existing = await stripe.subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 10,
  });
  const liveSub = existing.data.find(
    (s) =>
      s.status === "active" ||
      s.status === "trialing" ||
      s.status === "past_due",
  );
  if (liveSub) {
    await syncSubscriptionObject(liveSub, user._id);
    throw new Error(
      "You already have a subscription. Manage or switch your plan in the billing portal.",
    );
  }

  // Only offer the free trial if the user has never had a subscription before
  const hasPriorSubscription =
    Boolean(user.hasHadTrial) || existing.data.length > 0;
  const trialDays = getTrialDays();
  const applyTrial = !hasPriorSubscription && trialDays > 0;

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: user._id,
    line_items: [{ price: priceId, quantity: 1 }],
    allow_promotion_codes: true,
    metadata: {
      userId: user._id,
      interval,
    },
    subscription_data: {
      metadata: {
        userId: user._id,
      },
      ...(applyTrial ? { trial_period_days: trialDays } : {}),
    },
    success_url: flow === "signup"
      ? frontendUrl("/auth/register?checkout=complete")
      : frontendUrl("/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}"),
    cancel_url: flow === "signup"
      ? frontendUrl("/auth/register?checkout=canceled")
      : frontendUrl("/billing?checkout=canceled"),
  });

  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL");
  }

  return { url: session.url };
}

export async function createPortalSession(
  user: Serialized<UserDoc>,
  returnPath?: string,
): Promise<{ url: string }> {
  if (!user.stripeCustomerId) {
    throw new Error("No billing account found for this user");
  }

  const stripe = getStripe();
  const safePath =
    returnPath &&
    returnPath.startsWith("/") &&
    !returnPath.startsWith("//") &&
    !returnPath.startsWith("/\\")
      ? returnPath
      : `/user/${encodeURIComponent(user.username)}`;

  const session = await stripe.billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: frontendUrl(safePath),
  });

  return { url: session.url };
}

export async function syncCheckoutSession(
  user: Serialized<UserDoc>,
  sessionId?: string,
): Promise<Serialized<UserDoc>> {
  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return user;
  }

  const stripe = getStripe();

  if (sessionId) {
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["subscription"],
    });

    const sessionCustomerId = getStringId(session.customer);
    const belongsToUser =
      session.client_reference_id === user._id ||
      session.metadata?.userId === user._id ||
      (Boolean(user.stripeCustomerId) &&
        sessionCustomerId === user.stripeCustomerId);

    if (!belongsToUser) {
      throw new Error("Checkout session does not belong to this user");
    }

    if (sessionCustomerId && !user.stripeCustomerId) {
      await users.updateSubscription(user._id, {
        stripeCustomerId: sessionCustomerId,
      });
    }

    if (session.subscription) {
      const updated =
        typeof session.subscription === "string"
          ? await syncSubscriptionById(session.subscription, user._id)
          : await syncSubscriptionObject(session.subscription, user._id);
      if (updated) return updated;
    }
  }

  return syncCustomerSubscriptions(user);
}

function extractInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const fromParent = getStringId(
    invoice.parent?.subscription_details?.subscription,
  );
  if (fromParent) return fromParent;

  const legacy = (
    invoice as unknown as {
      subscription?: string | { id: string } | null;
    }
  ).subscription;
  return getStringId(legacy);
}

export async function handleStripeWebhook(
  rawBody: string,
  signature: string,
): Promise<{ received: true; duplicate?: boolean; type: string }> {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is not configured");
  }

  const stripe = getStripe();
  const event = await stripe.webhooks.constructEventAsync(
    rawBody,
    signature,
    webhookSecret,
  );

  const leaseId = crypto.randomUUID();
  if (!await users.claimStripeEvent(event.id, event.type, leaseId)) {
    return { received: true, duplicate: true, type: event.type };
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === "subscription" && session.subscription) {
          const subId = getStringId(session.subscription);
          const userId =
            session.client_reference_id || session.metadata?.userId || undefined;
          const customerId = getStringId(session.customer);
          if (userId && customerId) {
            await users.updateSubscription(userId, {
              stripeCustomerId: customerId,
            });
          }
          if (subId) {
            await syncSubscriptionById(subId, userId);
          }
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const eventSub = event.data.object as Stripe.Subscription;
        await syncSubscriptionObject(eventSub);
        break;
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const subId = extractInvoiceSubscriptionId(invoice);
        if (subId) {
          await syncSubscriptionById(subId);
        }
        break;
      }

      default:
        break;
    }
    await users.completeStripeEvent(event.id, leaseId);
  } catch (err) {
    await users.releaseStripeEvent(event.id, leaseId).catch(() => {});
    throw err;
  }

  return { received: true, type: event.type };
}

async function runBestEffortStripe(
  errorContext: string,
  fn: (stripe: Stripe) => Promise<unknown>,
): Promise<void> {
  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return;
  }
  try {
    await fn(getStripe());
  } catch (err) {
    console.error(`[billing] ${errorContext}:`, err);
  }
}

export async function cancelUserSubscriptionIfActive(
  user: Serialized<UserDoc>,
): Promise<void> {
  if (!user.stripeSubscriptionId) {
    return;
  }
  const subId = user.stripeSubscriptionId;
  await runBestEffortStripe(
    `Failed to cancel subscription ${subId} during account deletion`,
    (stripe) => stripe.subscriptions.cancel(subId),
  );
}

export async function syncCustomerEmail(
  user: Serialized<UserDoc>,
  newEmail: string,
): Promise<void> {
  if (!user.stripeCustomerId) {
    return;
  }
  const customerId = user.stripeCustomerId;
  await runBestEffortStripe(
    `Failed to sync email for Stripe customer ${customerId}`,
    (stripe) => stripe.customers.update(customerId, { email: newEmail }),
  );
}
