import {
  billingApi,
  type BillingPlansResponse,
  type PlanPriceInfo,
  type SubscriptionInfo,
} from "$lib/api";

export const EMPTY_BILLING_PLANS: BillingPlansResponse = {
  configured: false,
  trialDays: 14,
  plans: { monthly: null, yearly: null },
};

export async function getPlansSafe(
  fetchFn?: typeof fetch,
): Promise<BillingPlansResponse> {
  return billingApi.getPlans(fetchFn).catch(() => EMPTY_BILLING_PLANS);
}

export function formatPrice(unitAmount: number, currency: string): string {
  const amount = unitAmount / 100;
  const hasCents = unitAmount % 100 !== 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(amount);
}

export function formatBillingDate(timestampMs: number | null): string {
  if (!timestampMs) return "—";
  return new Date(timestampMs).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function computeYearlySavingsPercent(
  monthly: PlanPriceInfo | null,
  yearly: PlanPriceInfo | null,
): number | null {
  if (!monthly || !yearly) return null;
  if (monthly.currency !== yearly.currency || monthly.unitAmount <= 0) {
    return null;
  }
  const annualized = monthly.unitAmount * 12;
  if (yearly.unitAmount >= annualized) return null;
  return Math.round(((annualized - yearly.unitAmount) / annualized) * 100);
}

export type BadgeTone = "success" | "warning" | "danger" | "neutral" | "admin";

export function getSubscriptionBadge(sub?: SubscriptionInfo | null): {
  label: string;
  tone: BadgeTone;
} {
  if (!sub) return { label: "No subscription", tone: "neutral" };
  if (sub.isAdminBypass && sub.status === "none") {
    return { label: "Admin access", tone: "admin" };
  }
  switch (sub.status) {
    case "active":
      return sub.cancelAtPeriodEnd
        ? { label: "Canceling", tone: "warning" }
        : { label: "Active", tone: "success" };
    case "trialing":
      return sub.cancelAtPeriodEnd
        ? { label: "Trial ending", tone: "warning" }
        : { label: "Free trial", tone: "success" };
    case "past_due":
      return { label: "Payment past due", tone: "danger" };
    case "unpaid":
      return { label: "Unpaid", tone: "danger" };
    case "canceled":
      return { label: "Canceled", tone: "neutral" };
    case "paused":
      return { label: "Paused", tone: "warning" };
    case "incomplete":
    case "incomplete_expired":
      return { label: "Incomplete", tone: "warning" };
    default:
      return { label: "No subscription", tone: "neutral" };
  }
}

export function formatIntervalLabel(
  interval: SubscriptionInfo["interval"],
): string {
  if (interval === "year") return "Yearly";
  if (interval === "month") return "Monthly";
  return "—";
}

export function formatSubscriptionSummary(
  sub?: SubscriptionInfo | null,
): string {
  if (!sub) {
    return "Choose a monthly or yearly plan to activate your Hold My Mail inbox.";
  }
  if (sub.isAdminBypass && sub.status === "none") {
    return "Full access is enabled for your admin account.";
  }
  if (sub.status === "trialing") {
    return `${formatIntervalLabel(sub.interval)} plan · Free trial ends ${formatBillingDate(
      sub.trialEnd ?? sub.currentPeriodEnd,
    )}.`;
  }
  if (sub.status === "active") {
    const timing = sub.cancelAtPeriodEnd
      ? `Access until ${formatBillingDate(sub.currentPeriodEnd)}`
      : `Renews ${formatBillingDate(sub.currentPeriodEnd)}`;
    return `${formatIntervalLabel(sub.interval)} plan · ${timing}.`;
  }
  if (sub.status === "past_due" || sub.status === "unpaid") {
    return "Payment failed. Update your payment method to restore access.";
  }
  if (sub.status === "canceled") {
    return "Your subscription has ended. Choose a plan to resubscribe.";
  }
  if (sub.status === "none") {
    return "Choose a monthly or yearly plan to activate your Hold My Mail inbox.";
  }
  return `Status: ${getSubscriptionBadge(sub).label}`;
}
