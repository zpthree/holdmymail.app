import { authApi } from "$lib/api";
import {
  AUTH_EMAIL_COOKIE,
  AUTH_TIMEZONE_COOKIE,
  AUTH_TOKEN_COOKIE,
  AUTH_USERNAME_COOKIE,
  AUTH_USER_ID_COOKIE,
} from "$lib/auth-cookies";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies, fetch }) => {
  const token = cookies.get(AUTH_TOKEN_COOKIE) ?? cookies.get("hmm_token");

  cookies.delete(AUTH_TOKEN_COOKIE, { path: "/" });
  cookies.delete("hmm_token", { path: "/" });
  cookies.delete(AUTH_USER_ID_COOKIE, { path: "/" });
  cookies.delete(AUTH_EMAIL_COOKIE, { path: "/" });
  cookies.delete(AUTH_USERNAME_COOKIE, { path: "/" });
  cookies.delete(AUTH_TIMEZONE_COOKIE, { path: "/" });

  if (token) {
    try {
      await authApi.logout(token, fetch);
    } catch {
      // Ignore upstream logout errors; cookies are already cleared
    }
  }

  return {};
};
