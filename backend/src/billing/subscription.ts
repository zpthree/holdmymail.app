import { isAdmin } from "../admin";
import type {
  BillingInterval,
  SubscriptionStatus,
  UserDoc,
} from "../db/types";

export interface SubscriptionInfo {
  status: SubscriptionStatus;
  hasAccess: boolean;
  isAdminBypass: boolean;
  interval: BillingInterval | null;
  currentPeriodEnd: number | null;
  trialEnd: number | null;
  cancelAtPeriodEnd: boolean;
  trialEligible: boolean;
  hasCustomer: boolean;
}

const ACTIVE_STATUSES = new Set<SubscriptionStatus>(["active", "trialing"]);

export function getTrialDays(): number {
  const raw = process.env.STRIPE_TRIAL_DAYS;
  if (raw === undefined || raw === "") return 14;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed < 0) return 14;
  return parsed;
}

export function hasActiveSubscription(
  user: Pick<
    UserDoc,
    "username" | "email" | "subscriptionStatus"
  > | null | undefined,
): boolean {
  if (!user) return false;
  if (isAdmin(user.username, user.email)) return true;
  if (!user.subscriptionStatus) return false;
  return ACTIVE_STATUSES.has(user.subscriptionStatus);
}

export function serializeSubscription(
  user: Pick<
    UserDoc,
    | "username"
    | "email"
    | "stripeCustomerId"
    | "subscriptionStatus"
    | "subscriptionInterval"
    | "subscriptionCurrentPeriodEnd"
    | "subscriptionTrialEnd"
    | "subscriptionCancelAtPeriodEnd"
    | "hasHadTrial"
  >,
): SubscriptionInfo {
  const adminBypass = isAdmin(user.username, user.email);
  const status: SubscriptionStatus = user.subscriptionStatus ?? "none";
  const hasAccess = adminBypass || ACTIVE_STATUSES.has(status);
  const trialDays = getTrialDays();

  return {
    status,
    hasAccess,
    isAdminBypass: adminBypass,
    interval: user.subscriptionInterval ?? null,
    currentPeriodEnd: user.subscriptionCurrentPeriodEnd ?? null,
    trialEnd: user.subscriptionTrialEnd ?? null,
    cancelAtPeriodEnd: Boolean(user.subscriptionCancelAtPeriodEnd),
    trialEligible: !user.hasHadTrial && trialDays > 0,
    hasCustomer: Boolean(user.stripeCustomerId),
  };
}
