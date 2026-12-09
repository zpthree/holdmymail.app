import { searchApi, type SearchResponse, type SearchType } from "$lib/api";
import type { PageLoad } from "./$types";

const VALID_TYPES = new Set<SearchType>(["all", "links", "emails", "sources", "documents"]);

const EMPTY_RESULTS: SearchResponse = {
  query: "",
  links: [],
  emails: [],
  sources: [],
  documents: [],
  counts: { links: 0, emails: 0, sources: 0, documents: 0 },
};

export const load: PageLoad = async ({ parent, url, fetch }) => {
  const { token } = await parent();
  const query = (url.searchParams.get("q") ?? "").trim();
  const rawType = (url.searchParams.get("type") ?? "all").toLowerCase() as SearchType;
  const type: SearchType = VALID_TYPES.has(rawType) ? rawType : "all";

  if (!token || !query) {
    return {
      query,
      type,
      results: EMPTY_RESULTS,
      error: null as string | null,
    };
  }

  try {
    const results = await searchApi.search(query, token, {
      type,
      limit: type === "all" ? 15 : 50,
      fetch,
    });
    return { query, type, results, error: null as string | null };
  } catch (err) {
    return {
      query,
      type,
      results: { ...EMPTY_RESULTS, query },
      error: err instanceof Error ? err.message : "Search failed",
    };
  }
};
