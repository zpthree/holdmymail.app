<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import DeleteLinksButton from "$lib/components/DeleteLinksButton.svelte";
  import LoadMoreButton from "$lib/components/LoadMoreButton.svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { linkApi, type Link } from "$lib/api";
  import { auth } from "$lib/stores/auth";
  import { invalidateAll } from "$app/navigation";
  import { PAGE_SIZE } from "$lib/constants";
  import { createPaginatedList } from "$lib/pagination.svelte";
  import { createSelection } from "$lib/selection.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import LinkList from "$lib/components/LinkList.svelte";
  import TagFilter from "$lib/components/TagFilter.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import { applyTagFilter, tagFilterHref } from "$lib/tagFilter";

  let { data } = $props();

  const selection = createSelection();
  let deleting = $state(false);
  const pendingVisibility = new SvelteSet<string>();

  let linkOverrides = $state<
    Record<string, { hidden: boolean; publishedAt?: number }>
  >({});

  let favoriteOverrides = $state<Record<string, boolean>>({});

  const list = createPaginatedList<Link>({
    initialItems: () => data.links,
    initialCursor: () => data.cursor,
    initialHasMore: () => data.hasMore,
    resetDeps: () => data.selectedTags,
    onReset: () => {
      linkOverrides = {};
      favoriteOverrides = {};
      selection.clear();
    },
    canLoadMore: () => Boolean($auth.token),
    fetchPage: (cursor) =>
      linkApi.listPaginated(
        $auth.token!,
        PAGE_SIZE,
        cursor,
        [...data.selectedTags],
      ),
  });

  let links = $derived.by<Link[]>(() => {
    const merged = list.items.map((link) => {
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

  let deleteError = $state("");

  async function bulkDelete() {
    if (deleting || !selection.hasAny) return;
    if (!$auth.token) {
      deleteError = "Sign in to delete links.";
      return;
    }
    deleteError = "";
    deleting = true;
    try {
      await linkApi.bulkDelete(selection.ids(), $auth.token);
      selection.clear();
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
    if (!$auth.token || !selection.hasAny) return;

    if (pendingVisibility.size) return;
    visibilityError = "";
    const ids = selection.ids();
    for (const id of ids) pendingVisibility.add(id);
    try {
      const token = $auth.token;
      for (let start = 0; start < ids.length; start += 200) {
        const batch = ids.slice(start, start + 200);
        await linkApi.bulkSetHidden(batch, hidden, token);
        for (const id of batch) {
          linkOverrides[id] = { hidden };
        }
        selection.remove(batch);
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
        {#if selection.active}
          <button
            class="btn btn-white btn-sm"
            onclick={() => selection.toggleAll(links.map((l) => l._id))}
          >
            {selection.size === links.length ? "Deselect All" : "Select All"}
          </button>
          {#if selection.hasAny}
            <button
              class="btn btn-white btn-sm"
              onclick={() => bulkSetHidden(true)}
              disabled={pendingVisibility.size > 0}
              title="Hide from your public feed">Hide</button
            >
            <button
              class="btn btn-white btn-sm"
              onclick={() => bulkSetHidden(false)}
              disabled={pendingVisibility.size > 0}
              title="Show on your public feed">Unhide</button
            >
            <DeleteLinksButton bulk count={selection.size} {deleting} onconfirm={bulkDelete} />
          {/if}
          <button class="btn btn-white btn-sm" onclick={selection.exit}>Cancel</button>
        {:else}
          <button class="btn btn-white btn-sm" onclick={selection.enter}>Select</button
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
    <div class="empty-state">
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
      {links}
      tagHref={(tag) => tagFilterHref("/links", [tag.name])}
      detailsHref={(link) => `/links/${link._id}`}
      selectMode={selection.active}
      selected={selection.selected}
      onToggleSelect={selection.toggle}
      onSetHidden={setHidden}
      {pendingVisibility}
      onFavorite={setFavorite}
      {pendingFavorites}
    />

    <LoadMoreButton
      hasMore={list.hasMore}
      loading={list.loadingMore}
      onclick={list.loadMore}
    />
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

  .bulk-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .bulk-actions :global(.btn) {
    padding: 0.42rem 0.85rem;
    font-size: 0.86rem;
  }
</style>
