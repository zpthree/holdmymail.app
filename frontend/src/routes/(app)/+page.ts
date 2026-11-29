import { billingApi } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ fetch }) => {
  const plans = await billingApi.getPlans(fetch).catch(() => ({
    configured: false,
    trialDays: 14,
    plans: { monthly: null, yearly: null },
  }));

  return { plans };
};
