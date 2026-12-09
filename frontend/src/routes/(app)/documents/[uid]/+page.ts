import { documentApi, type SavedDocument } from "$lib/api";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent, params, fetch }) => {
  const { token } = await parent();
  if (!token || !params.uid) {
    return {
      doc: null as SavedDocument | null,
      error: "Note not found" as string | null,
    };
  }

  try {
    const doc = await documentApi.get(params.uid, token, fetch);
    return {
      doc,
      error: null as string | null,
    };
  } catch (e) {
    return {
      doc: null as SavedDocument | null,
      error: e instanceof Error ? e.message : "Failed to load note",
    };
  }
};
