import { documentApi, type LinkTag, type SavedDocumentListItem } from "$lib/api";
import { PAGE_SIZE } from "$lib/constants";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent, url, fetch }) => {
  const { token } = await parent();
  const selectedTags = url.searchParams.getAll("tag");
  if (!token) {
    return {
      docs: [] as SavedDocumentListItem[],
      cursor: null as string | null,
      hasMore: false,
      tags: [] as LinkTag[],
      selectedTags,
      error: null as string | null,
    };
  }

  try {
    const [result, tags] = await Promise.all([
      documentApi.listPaginated(
        token,
        PAGE_SIZE,
        undefined,
        selectedTags,
        fetch,
      ),
      documentApi.listTags(token, fetch),
    ]);
    return {
      docs: result.items,
      cursor: result.hasMore ? result.cursor : null,
      hasMore: result.hasMore,
      tags,
      selectedTags,
      error: null as string | null,
    };
  } catch (e) {
    return {
      docs: [] as SavedDocumentListItem[],
      cursor: null as string | null,
      hasMore: false,
      tags: [] as LinkTag[],
      selectedTags,
      error: e instanceof Error ? e.message : "Failed to load notes",
    };
  }
};
