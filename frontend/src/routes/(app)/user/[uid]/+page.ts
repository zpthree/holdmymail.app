import { error, redirect } from "@sveltejs/kit";
import { ApiError, authApi } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, parent, fetch }) => {
  const { token, user } = await parent();
  if (!token || !user) {
    throw redirect(302, "/auth/login");
  }

  // Only allow users to view their own page
  if (params.uid !== user.username) {
    throw redirect(302, `/user/${user.username}`);
  }

  try {
    const fullUser = await authApi.getUser(user.id, token, fetch);
    return { user: fullUser };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      throw redirect(302, "/auth/logout");
    }
    throw error(
      err instanceof ApiError ? err.status : 503,
      err instanceof Error ? err.message : "Failed to load profile",
    );
  }
};
