import { getPlansSafe } from "$lib/billing";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ fetch }) => {
  const plans = await getPlansSafe(fetch);
  return { plans };
};
