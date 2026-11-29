<script lang="ts">
  import { publicApi, type PublicLink } from "$lib/api";
  import { PAGE_SIZE } from "$lib/constants";
  import SEO from "$lib/components/SEO.svelte";
  import LinkList from "$lib/components/LinkList.svelte";
  import TagFilter from "$lib/components/TagFilter.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import { applyTagFilter, tagFilterHref } from "$lib/tagFilter";

  import { invalidateAll } from "$app/navigation";

  let { data } = $props();
  let following = $derived(data.following);

  let saving = $state(false);
  let followError = $state("");
  async function toggleFollow() {
    if (!data.token || following === null || saving) return;
    saving = true;
    followError = "";
    try {
      const username = data.username;
      const result = await publicApi.setFollowing(username, !following, data.token);
      if (data.username === username) following = result.following;
    } catch (err) {
      followError = err instanceof Error ? err.message : "Could not update follow status";
    } finally {
      saving = false;
    }
  }

  // Paginated state (reset from each load, then mutated by loadMore)
  let extraLinks = $state<PublicLink[]>([]);
  let cursor = $state<string | null>(null);
  let hasMore = $state(false);
  let loadingMore = $state(false);

  $effect(() => {
    cursor = data.cursor;
    hasMore = data.hasMore;
    extraLinks = [];
  });

  let links = $derived.by<PublicLink[]>(() => {
    if (extraLinks.length === 0) return data.links;
    const seen = new Set(data.links.map((l) => l._id));
    const unique = extraLinks.filter((l) => !seen.has(l._id));
    return [...data.links, ...unique];
  });

  let feedPath = $derived(`/feed/${data.username}`);
  let filtering = $derived(data.selectedTags.length > 0);
  // Current view (feed + active tag filter), used for sharing and canonical URL
  let viewPath = $derived(tagFilterHref(feedPath, data.selectedTags));
  let viewTitle = $derived(
    filtering
      ? `${data.username}'s links tagged ${data.selectedTags.join(", ")}`
      : `${data.username}'s links`,
  );

  async function loadMore() {
    if (!cursor || loadingMore) return;
    loadingMore = true;
    try {
      const result = await publicApi.listLinks(
        data.username,
        PAGE_SIZE,
        cursor,
        data.selectedTags,
      );
      extraLinks = [...extraLinks, ...result.items];
      cursor = result.hasMore ? result.cursor : null;
      hasMore = result.hasMore;
    } catch (err) {
      console.error("Failed to load more:", err);
    } finally {
      loadingMore = false;
    }
  }
</script>

<SEO
  path={viewPath}
  data={{
    meta_title: viewTitle,
    meta_description: filtering
      ? `Links tagged ${data.selectedTags.join(", ")}, saved and shared by ${data.username}`
      : `Links saved and shared by ${data.username}`,
  }}
/>

<div class="feed">
  <header>
    <h1>{data.username}'s links</h1>
  </header>

  <div class="toolbar">
    {#if data.tags.length > 0 || filtering}
      <TagFilter
        tags={data.tags}
        selected={data.selectedTags}
        onchange={(names) => applyTagFilter(feedPath, names)}
      />
    {/if}
    {#if !data.user}
      <a class="btn btn-black" href={`/auth/login?next=${encodeURIComponent(feedPath)}`}>Sign in to follow</a>
    {:else if data.user.username !== data.username}
      {#if !data.user.subscription.hasAccess}
        <a class="btn btn-black" href="/billing">Subscribe to follow</a>
      {:else if following === null}
        <button class="btn" onclick={() => invalidateAll()}>Retry loading follow status</button>
      {:else}
        <button class="btn btn-black" disabled={saving} onclick={toggleFollow}>
          {following ? "Unfollow feed" : "Follow feed"}
        </button>
      {/if}
      {#if followError}<span role="alert">{followError}</span>{/if}
    {/if}
    <div class="share">
      <ShareButton path={viewPath} title={viewTitle} />
    </div>
  </div>

  {#if links.length === 0}
    <div class="empty">
      {#if filtering}
        <p>No links with {data.selectedTags.length > 1 ? "these tags" : "this tag"}</p>
        <p class="hint"><a href={feedPath}>Show all links</a></p>
      {:else}
        <p>No links shared yet</p>
      {/if}
    </div>
  {:else}
    <LinkList {links} detailsHref={(link) => `${feedPath}/links/${link._id}`} tagHref={(tag) => tagFilterHref(feedPath, [tag.name])} />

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
  .feed {
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  header {
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 1rem;
  }

  h1 {
    margin: 0;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
    overflow-wrap: anywhere;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.75rem;
    margin-bottom: 2rem;
  }

  .share {
    margin-left: auto;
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

  .load-more {
    display: flex;
    justify-content: center;
    padding: 1.5rem 0 0;
  }
</style>
