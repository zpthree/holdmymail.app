import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

const NON_AUTH_ROUTES = [
  "/",
  "/inbox/decluttering-your-inbox",
  "/inbox/hold-my-link",
  "/inbox/screenshots-from-the-app",
];

function isSubscriptionExemptRoute(pathname: string): boolean {
  return (
    pathname === "/billing" ||
    pathname.startsWith("/billing/") ||
    pathname === "/user" ||
    pathname.startsWith("/user/") ||
    pathname.startsWith("/feed/") ||
    NON_AUTH_ROUTES.includes(pathname)
  );
}

export const load: LayoutServerLoad = async ({ cookies, url, parent }) => {
  const { token: parentToken, user } = await parent();
  const token = parentToken ?? cookies.get("hmm_token");

  const isPublicFeed = url.pathname.startsWith("/feed/");

  // If not logged in, redirect to login
  if (!token && !isPublicFeed && !NON_AUTH_ROUTES.includes(url.pathname)) {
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
