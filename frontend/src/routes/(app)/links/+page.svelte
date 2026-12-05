<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import DeleteLinksButton from "$lib/components/DeleteLinksButton.svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { linkApi, type Link } from "$lib/api";
  import { auth } from "$lib/stores/auth";
  import { invalidateAll } from "$app/navigation";
  import { PAGE_SIZE } from "$lib/constants";
  import SEO from "$lib/components/SEO.svelte";
  import LinkList from "$lib/components/LinkList.svelte";
  import TagFilter from "$lib/components/TagFilter.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import { applyTagFilter, tagFilterHref } from "$lib/tagFilter";

  let { data } = $props();

  // Paginated state (reset from each load, then mutated by loadMore)
  let extraLinks = $state<Link[]>([]);
  let cursor = $derived<string | null>(data.cursor);
  let hasMore = $derived<boolean>(data.hasMore);
  let loadingMore = $state(false);
  let loadMoreVersion = 0;

  $effect(() => {
    void data.links;
    void data.selectedTags;
    loadMoreVersion++;
    loadingMore = false;
    extraLinks = [];
    linkOverrides = {};
    favoriteOverrides = {};
    selected = new Set();
  });

  let linkOverrides = $state<
    Record<string, { hidden: boolean; publishedAt?: number }>
  >({});

  let favoriteOverrides = $state<Record<string, boolean>>({});
  let links = $derived.by<Link[]>(() => {
    const seen = new Set(data.links.map((l) => l._id));
    const unique = extraLinks.filter((l) => !seen.has(l._id));
    const merged = [...data.links, ...unique].map((link) => {
      const override = linkOverrides[link._id];
      if (favoriteOverrides[link._id] !== undefined) {
        link = { ...link, favorite: favoriteOverrides[link._id] };
      }
      if (!override) return link;
      return {
        ...link,
        hidden: override.hidden,
        ...(override.publishedAt !== undefined
          ? { publishedAt: override.publishedAt }
          : {}),
      };
    });
    if (Object.keys(linkOverrides).length === 0) return merged;
    return merged.sort((a, b) => {
      const diff =
        (b.publishedAt ?? b._creationTime) - (a.publishedAt ?? a._creationTime);
      return diff !== 0 ? diff : b._id.localeCompare(a._id);
    });
  });

  let filtering = $derived(data.selectedTags.length > 0);
  // Public feed with the current tag filter applied, so it can be shared as-is
  let feedUrl = $derived(
    data.user?.linksPublic
      ? tagFilterHref(`/feed/${data.user.username}`, data.selectedTags)
      : null,
  );

  async function loadMore() {
    if (!$auth.token || !cursor || loadingMore) return;
    const version = loadMoreVersion;
    const tagsSnapshot = [...data.selectedTags];
    loadingMore = true;
    try {
      const result = await linkApi.listPaginated(
        $auth.token,
        PAGE_SIZE,
        cursor,
        tagsSnapshot,
      );
      if (version !== loadMoreVersion) return;
      extraLinks = [...extraLinks, ...result.items];
      cursor = result.hasMore ? result.cursor : null;
      hasMore = result.hasMore;
    } catch (err) {
      console.error("Failed to load more:", err);
    } finally {
      if (version === loadMoreVersion) {
        loadingMore = false;
      }
    }
  }

  let selectMode = $state(false);
  let selected = $state<Set<string>>(new Set());
  let deleting = $state(false);
  const pendingVisibility = new SvelteSet<string>();
  let selecting = $derived(selected.size > 0);

  function enterSelectMode() {
    selectMode = true;
  }

  function exitSelectMode() {
    selectMode = false;
    selected = new Set();
  }

  function toggleSelect(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selected = next;
  }

  function toggleAll() {
    if (selected.size === links.length) {
      selected = new Set();
    } else {
      selected = new Set(links.map((l) => l._id));
    }
  }

  let deleteError = $state("");

  async function bulkDelete() {
    if (deleting || selected.size === 0) return;
    if (!$auth.token) {
      deleteError = "Sign in to delete links.";
      return;
    }
    deleteError = "";
    deleting = true;
    try {
      await linkApi.bulkDelete([...selected], $auth.token);
      selected = new Set();
      await invalidateAll();
    } catch (err) {
      deleteError = err instanceof Error ? err.message : "Failed to delete links";
    } finally {
      deleting = false;
    }
  }

  const pendingFavorites = new SvelteSet<string>();
  let favoriteError = $state("");

  async function setFavorite(id: string, favorite: boolean) {
    if (pendingFavorites.has(id)) return;
    favoriteError = "";
    pendingFavorites.add(id);
    try {
      if (!$auth.token) throw new Error("Sign in required");
      await linkApi.update(id, { favorite }, $auth.token);
      favoriteOverrides[id] = favorite;
    } catch {
      favoriteError = "Couldn’t update your favorite. Please try again.";
    } finally {
      pendingFavorites.delete(id);
    }
  }

  let visibilityError = $state("");

  async function setHidden(id: string, hidden: boolean) {
    if (pendingVisibility.has(id)) return;
    visibilityError = "";
    pendingVisibility.add(id);
    try {
      if (!$auth.token) throw new Error("Sign in required");
      const updated = await linkApi.update(id, { hidden }, $auth.token);
      linkOverrides[id] = { hidden, publishedAt: updated.publishedAt };
    } catch {
      visibilityError = "Couldn’t change this link’s public feed visibility. Please try again.";
    } finally {
      pendingVisibility.delete(id);
    }
  }

  async function bulkSetHidden(hidden: boolean) {
    if (!$auth.token || selected.size === 0) return;

    if (pendingVisibility.size) return;
    visibilityError = "";
    const ids = [...selected];
    for (const id of ids) pendingVisibility.add(id);
    try {
      const token = $auth.token;
      for (let start = 0; start < ids.length; start += 200) {
        const batch = ids.slice(start, start + 200);
        await linkApi.bulkSetHidden(batch, hidden, token);
        const remaining = new Set(selected);
        for (const id of batch) {
          remaining.delete(id);
          linkOverrides[id] = { hidden };
        }
        selected = remaining;
      }
      await invalidateAll();
    } catch (err) {
      visibilityError =
        err instanceof Error
          ? err.message
          : "Couldn’t update visibility for the selected links. Please try again.";
    } finally {
      for (const id of ids) pendingVisibility.delete(id);
    }
  }
</script>

<SEO
  path="/links"
  data={{
    meta_title: "Links",
    meta_description: "View your saved links",
  }}
/>

<div class="links-list">
  <header>
    <h1>Links</h1>
    {#if links.length > 0}
      <div class="bulk-actions">
        {#if selectMode}
          <button class="btn btn-white" onclick={toggleAll}>
            {selected.size === links.length ? "Deselect All" : "Select All"}
          </button>
          {#if selecting}
            <button
              class="btn btn-white"
              onclick={() => bulkSetHidden(true)}
              disabled={pendingVisibility.size > 0}
              title="Hide from your public feed">Hide</button
            >
            <button
              class="btn btn-white"
              onclick={() => bulkSetHidden(false)}
              disabled={pendingVisibility.size > 0}
              title="Show on your public feed">Unhide</button
            >
            <DeleteLinksButton bulk count={selected.size} {deleting} onconfirm={bulkDelete} />
          {/if}
          <button class="btn btn-white" onclick={exitSelectMode}>Cancel</button>
        {:else}
          <button class="btn btn-white" onclick={enterSelectMode}>Select</button
          >
        {/if}
      </div>
    {/if}
  </header>

  {#if deleteError}
    <p role="alert">{deleteError}</p>
  {/if}

  {#if data.tags.length > 0 || filtering || feedUrl}
    <div class="toolbar">
      {#if data.tags.length > 0 || filtering}
        <TagFilter
          tags={data.tags}
          selected={data.selectedTags}
          onchange={(names) => applyTagFilter("/links", names)}
        />
      {/if}
      {#if feedUrl}
        <div class="feed-actions">
          <a href={feedUrl} class="feed-link">Public feed <HeroIcon name="arrow-top-right-on-square" /></a>
          <ShareButton
            path={feedUrl}
            title={filtering
              ? `${data.user?.username}'s links tagged ${data.selectedTags.join(", ")}`
              : `${data.user?.username}'s links`}
            label={filtering ? "Share filtered feed" : "Share feed"}
          />
        </div>
      {/if}
    </div>
  {/if}

  {#if links.length === 0}
    <div class="empty">
      {#if filtering}
        <p>No links with {data.selectedTags.length > 1 ? "these tags" : "this tag"}</p>
        <p class="hint"><a href="/links">Show all links</a></p>
      {:else}
        <p>No saved links yet</p>
        <p class="hint">Use the Chrome extension to save links from any page</p>
      {/if}
    </div>
  {:else}
    {#if favoriteError}<p role="alert">{favoriteError}</p>{/if}
    {#if visibilityError}
      <p role="alert">{visibilityError}</p>
    {/if}
    <LinkList
      layout="grid"
      inlineActions
      {links}
      tagHref={(tag) => tagFilterHref("/links", [tag.name])}
      detailsHref={(link) => `/links/${link._id}`}
      {selectMode}
      {selected}
      onToggleSelect={toggleSelect}
      onSetHidden={setHidden}
      {pendingVisibility}
      onFavorite={setFavorite}
      {pendingFavorites}
    />

    {#if hasMore}
      <div class="load-more">
        <button class="btn btn-black" onclick={loadMore} disabled={loadingMore}>
          {loadingMore ? "Loading…" : "Load More"}
        </button>
      </div>
    {/if}
  {/if}
</div>

<style>
  .links-list {
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2.5rem) 3.5rem;
    max-width: var(--shell-width);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    border-bottom: 4px double var(--ink);
    padding-bottom: 1rem;
  }

  h1 {
    margin: 0;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 2rem;
  }

  .feed-actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-left: auto;
  }

  .feed-link {
    color: var(--ink-muted);
    font-weight: 500;
    font-size: var(--fs-sm);
    text-decoration: none;

    &:hover {
      color: var(--ink);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .empty {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface-subtle);
    padding: 2.5rem 1.5rem;
    text-align: center;
  }

  .empty p {
    margin: 0;
    color: var(--ink);
    font-weight: 600;
  }

  .empty .hint {
    margin-top: 0.4rem;
    color: var(--ink-muted);
    font-weight: 400;
    font-size: var(--fs-sm);
  }

  .empty .hint a {
    color: var(--accent);
  }

  .bulk-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .bulk-actions .btn {
    padding: 0.42rem 0.85rem;
    font-size: 0.86rem;
  }

  .load-more {
    display: flex;
    justify-content: center;
    padding: 1.5rem 0 0;
  }
</style>
