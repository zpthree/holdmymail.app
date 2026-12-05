import type { Cookies } from "@sveltejs/kit";
import {
  AUTH_EMAIL_COOKIE,
  AUTH_TIMEZONE_COOKIE,
  AUTH_TOKEN_COOKIE,
  AUTH_USER_ID_COOKIE,
  AUTH_USERNAME_COOKIE,
  LEGACY_AUTH_TOKEN_COOKIE,
} from "$lib/auth-cookies";

export function clearAllAuthCookies(cookies: Cookies) {
  cookies.delete(LEGACY_AUTH_TOKEN_COOKIE, { path: "/" });
  cookies.delete(AUTH_TOKEN_COOKIE, { path: "/" });
  cookies.delete(AUTH_USER_ID_COOKIE, { path: "/" });
  cookies.delete(AUTH_EMAIL_COOKIE, { path: "/" });
  cookies.delete(AUTH_USERNAME_COOKIE, { path: "/" });
  cookies.delete(AUTH_TIMEZONE_COOKIE, { path: "/" });
}
