import { ApiError, authApi } from "$lib/api";
import {
  AUTH_COOKIE_MAX_AGE_SECONDS,
  AUTH_EMAIL_COOKIE,
  AUTH_TIMEZONE_COOKIE,
  AUTH_TOKEN_COOKIE,
  AUTH_USER_ID_COOKIE,
  AUTH_USERNAME_COOKIE,
} from "$lib/auth-cookies";
import { error } from "@sveltejs/kit";
import type { Cookies } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

const OBJECT_ID_RE = /^[a-fA-F0-9]{24}$/;

function clearAllAuthCookies(cookies: Cookies) {
  cookies.delete("hmm_token", { path: "/" });
  cookies.delete(AUTH_TOKEN_COOKIE, { path: "/" });
  cookies.delete(AUTH_USER_ID_COOKIE, { path: "/" });
  cookies.delete(AUTH_EMAIL_COOKIE, { path: "/" });
  cookies.delete(AUTH_USERNAME_COOKIE, { path: "/" });
  cookies.delete(AUTH_TIMEZONE_COOKIE, { path: "/" });
}

export const load: LayoutServerLoad = async ({ cookies, fetch, url }) => {
  if (url.pathname === "/auth/logout") {
    return { token: null, user: null };
  }

  const legacyToken = cookies.get("hmm_token");
  const token = cookies.get(AUTH_TOKEN_COOKIE) ?? legacyToken;
  const userId = cookies.get(AUTH_USER_ID_COOKIE);

  if (!token || !userId || !OBJECT_ID_RE.test(userId)) {
    if (token || userId) clearAllAuthCookies(cookies);
    return { token: null, user: null };
  }

  try {
    const user = await authApi.getUser(userId, token, fetch);
    if (legacyToken) {
      cookies.set(AUTH_TOKEN_COOKIE, token, { path: "/", httpOnly: true, sameSite: "lax", maxAge: AUTH_COOKIE_MAX_AGE_SECONDS });
      cookies.delete("hmm_token", { path: "/" });
    }
    return {
      token: `session:${user.id}`,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        name: user.name || "",
        timezone:
          user.timezone || cookies.get(AUTH_TIMEZONE_COOKIE) || "UTC",
        theme: user.theme,
        isAdmin: Boolean(user.isAdmin),
        linksPublic: Boolean(user.linksPublic),
        subscription: user.subscription,
      },
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404)) {
      clearAllAuthCookies(cookies);
      return { token: null, user: null };
    }
    error(503, "Your session could not be checked. Please try again.");
  }
};
