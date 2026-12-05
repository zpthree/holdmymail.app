import type { PaginatedResponse } from "$lib/api";

export interface PaginatedListOptions<T extends { _id: string }> {
  initialItems: () => T[];
  initialCursor: () => string | null;
  initialHasMore: () => boolean;
  resetDeps?: () => unknown;
  onReset?: () => void;
  canLoadMore?: () => boolean;
  fetchPage: (cursor: string) => Promise<PaginatedResponse<T>>;
}

export function createPaginatedList<T extends { _id: string }>(
  options: PaginatedListOptions<T>,
) {
  let extraItems = $state<T[]>([]);
  let cursorOverride = $state<string | null | undefined>(undefined);
  let hasMoreOverride = $state<boolean | undefined>(undefined);
  let loadingMore = $state(false);
  let version = 0;

  $effect(() => {
    void options.initialItems();
    void options.initialCursor();
    void options.initialHasMore();
    options.resetDeps?.();
    version++;
    loadingMore = false;
    extraItems = [];
    cursorOverride = undefined;
    hasMoreOverride = undefined;
    options.onReset?.();
  });

  const cursor = $derived(
    cursorOverride !== undefined ? cursorOverride : options.initialCursor(),
  );
  const hasMore = $derived(
    hasMoreOverride !== undefined ? hasMoreOverride : options.initialHasMore(),
  );

  const items = $derived.by<T[]>(() => {
    const base = options.initialItems();
    if (extraItems.length === 0) return base;
    const seen = new Set<string>();
    const merged: T[] = [];
    for (const item of base) {
      if (!seen.has(item._id)) {
        seen.add(item._id);
        merged.push(item);
      }
    }
    for (const item of extraItems) {
      if (!seen.has(item._id)) {
        seen.add(item._id);
        merged.push(item);
      }
    }
    return merged;
  });

  async function loadMore() {
    if (options.canLoadMore && !options.canLoadMore()) return;
    if (!cursor || loadingMore) return;
    const reqVersion = version;
    loadingMore = true;
    try {
      const result = await options.fetchPage(cursor);
      if (reqVersion !== version) return;
      extraItems = [...extraItems, ...result.items];
      cursorOverride = result.hasMore ? result.cursor : null;
      hasMoreOverride = result.hasMore;
    } catch (err) {
      console.error("Failed to load more:", err);
    } finally {
      if (reqVersion === version) {
        loadingMore = false;
      }
    }
  }

  return {
    get items() {
      return items;
    },
    get hasMore() {
      return hasMore;
    },
    get loadingMore() {
      return loadingMore;
    },
    loadMore,
  };
}
