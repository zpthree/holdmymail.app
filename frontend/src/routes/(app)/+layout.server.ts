import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

const NON_AUTH_ROUTES = [
  "/",
  "/inbox/decluttering-your-inbox",
  "/inbox/hold-my-link",
  "/inbox/screenshots-from-the-app",
];

function isPublicRoute(pathname: string): boolean {
  return NON_AUTH_ROUTES.includes(pathname) || pathname.startsWith("/feed/") || pathname.startsWith("/shared/");
}

function isSubscriptionExemptRoute(pathname: string): boolean {
  return (
    pathname === "/billing" ||
    pathname.startsWith("/billing/") ||
    pathname === "/user" ||
    pathname.startsWith("/user/") ||
    isPublicRoute(pathname)
  );
}

export const load: LayoutServerLoad = async ({ url, parent }) => {
  const { token, user } = await parent();

  // If not logged in, redirect to login
  if (!token && !isPublicRoute(url.pathname)) {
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
