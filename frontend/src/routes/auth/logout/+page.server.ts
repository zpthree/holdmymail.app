import { authApi } from "$lib/api";
import { AUTH_TOKEN_COOKIE, LEGACY_AUTH_TOKEN_COOKIE } from "$lib/auth-cookies";
import { clearAllAuthCookies } from "$lib/server/authCookies";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ cookies, fetch }) => {
  const token =
    cookies.get(AUTH_TOKEN_COOKIE) ?? cookies.get(LEGACY_AUTH_TOKEN_COOKIE);

  clearAllAuthCookies(cookies);

  if (token) {
    try {
      await authApi.logout(token, fetch);
    } catch {
      // Ignore upstream logout errors; cookies are already cleared
    }
  }

  return {};
};
