import { senderApi, type Sender } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, parent, fetch }) => {
  const { token } = await parent();
  if (!token) {
    return { sender: null as Sender | null, loadError: "" };
  }

  try {
    const sender = await senderApi.get(params.uid, token, fetch);
    return { sender, loadError: "" };
  } catch (err) {
    return {
      sender: null as Sender | null,
      loadError: err instanceof Error ? err.message : "Failed to load source",
    };
  }
};
