import { redirect } from "@sveltejs/kit";
import { billingApi } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent, fetch, url }) => {
  const { token, user } = await parent();
  if (!token || !user) {
    throw redirect(302, "/auth/login?next=/billing");
  }

  const checkoutState = url.searchParams.get("checkout");
  const sessionId = url.searchParams.get("session_id");

  const [plans, status] = await Promise.all([
    billingApi.getPlans(fetch).catch(() => ({
      configured: false,
      trialDays: 14,
      plans: { monthly: null, yearly: null },
    })),
    billingApi.getStatus(token, fetch).catch(() => ({
      configured: false,
      subscription: user.subscription ?? {
        status: "none" as const,
        hasAccess: false,
        isAdminBypass: Boolean(user.isAdmin),
        interval: null,
        currentPeriodEnd: null,
        trialEnd: null,
        cancelAtPeriodEnd: false,
        trialEligible: true,
        hasCustomer: false,
      },
    })),
  ]);

  return {
    plans,
    status,
    checkoutState,
    sessionId,
  };
};
