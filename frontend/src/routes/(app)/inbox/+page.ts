import { emailApi, type Email, type LinkTag } from "$lib/api";
import { PAGE_SIZE } from "$lib/constants";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent, url, fetch }) => {
  const { token } = await parent();
  const selectedTags = url.searchParams.getAll("tag");
  if (!token)
    return {
      emails: [] as Email[],
      cursor: null as string | null,
      hasMore: false,
      tags: [] as LinkTag[],
      selectedTags,
    };

  const [result, tags] = await Promise.all([
    emailApi.listPaginated(token, PAGE_SIZE, undefined, fetch, selectedTags),
    emailApi.listTags(token, fetch),
  ]);
  return {
    emails: result.items,
    cursor: result.hasMore ? result.cursor : null,
    hasMore: result.hasMore,
    tags,
    selectedTags,
  };
};
