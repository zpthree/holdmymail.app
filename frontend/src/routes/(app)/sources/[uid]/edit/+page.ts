import { redirect } from "@sveltejs/kit";
import { ApiError, senderApi, type Sender } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, parent, fetch }) => {
  const { token } = await parent();
  if (!token) {
    throw redirect(302, "/auth/login");
  }

  try {
    const sender = await senderApi.get(params.uid, token, fetch);
    return { sender, loadError: "" };
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      throw redirect(302, "/auth/logout");
    }
    return {
      sender: null as Sender | null,
      loadError: err instanceof Error ? err.message : "Failed to load source",
    };
  }
};
