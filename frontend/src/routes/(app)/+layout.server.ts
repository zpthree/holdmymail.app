import { redirect } from "@sveltejs/kit";
import { isPublicAppRoute } from "$lib/routes";
import type { LayoutServerLoad } from "./$types";

function isSubscriptionExemptRoute(pathname: string): boolean {
  return (
    pathname === "/billing" ||
    pathname.startsWith("/billing/") ||
    pathname === "/user" ||
    pathname.startsWith("/user/") ||
    isPublicAppRoute(pathname)
  );
}

export const load: LayoutServerLoad = async ({ url, parent }) => {
  const { token, user } = await parent();

  // If not logged in, redirect to login
  if (!token && !isPublicAppRoute(url.pathname)) {
    throw redirect(303, `/auth/login?next=${encodeURIComponent(url.pathname)}`);
  }

  const hasAccess = Boolean(user?.subscription?.hasAccess);

  if (token && url.pathname === "/") {
    throw redirect(303, hasAccess ? "/digests" : "/billing");
  }

  // Logged-in users without an active subscription are redirected to /billing
  if (token && user && !hasAccess && !isSubscriptionExemptRoute(url.pathname)) {
    throw redirect(303, "/billing");
  }

  return {};
};
