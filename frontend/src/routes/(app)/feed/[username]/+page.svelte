<script lang="ts">
  import { publicApi, type PublicLink } from "$lib/api";
  import { PAGE_SIZE } from "$lib/constants";
  import SEO from "$lib/components/SEO.svelte";
  import LinkList from "$lib/components/LinkList.svelte";
  import TagFilter from "$lib/components/TagFilter.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import { applyTagFilter, tagFilterHref, tagLabel } from "$lib/tagFilter";

  import { invalidateAll } from "$app/navigation";

  function viewKey(tags: string[]): string {
    return [...new Set(tags.map((t) => t.trim()).filter(Boolean))]
      .sort()
      .join("\0");
  }

  let { data } = $props();
  let following = $derived(data.following);
  let followedViews = $derived(data.followedViews);
  let currentViewKey = $derived(viewKey(data.selectedTags));

  let saving = $state(false);
  let followError = $state("");
  async function toggleFollow() {
    if (!data.token || following === null || saving) return;
    saving = true;
    followError = "";
    try {
      const username = data.username;
      const tags = [...data.selectedTags];
      const key = viewKey(tags);
      const result = await publicApi.setFollowing(
        username,
        !following,
        data.token,
        tags,
      );
      if (data.username === username && viewKey(data.selectedTags) === key) {
        following = result.following;
        followedViews = result.followedViews;
      }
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
  let loadMoreVersion = 0;
  let loadingMore = $state(false);

  $effect(() => {
    loadMoreVersion++;
    loadingMore = false;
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
  let displayName = $derived(data.firstName || data.username);
  let avatarFailed = $state(false);
  $effect(() => {
    void data.avatarUrl;
    avatarFailed = false;
  });
  let filtering = $derived(data.selectedTags.length > 0);
  // Current view (feed + active tag filter), used for sharing and canonical URL
  let viewPath = $derived(tagFilterHref(feedPath, data.selectedTags));
  let viewTitle = $derived(
    filtering
      ? `${displayName}'s links tagged ${data.selectedTags.join(", ")}`
      : `${displayName}'s links`,
  );

  async function loadMore() {
    if (!cursor || loadingMore) return;
    const version = loadMoreVersion;
    loadingMore = true;
    try {
      const result = await publicApi.listLinks(
        data.username,
        PAGE_SIZE,
        cursor,
        data.selectedTags,
      );
      if (version !== loadMoreVersion) return;
      extraLinks = [...extraLinks, ...result.items];
      cursor = result.hasMore ? result.cursor : null;
      hasMore = result.hasMore;
    } catch (err) {
      console.error("Failed to load more:", err);
    } finally {
      if (version === loadMoreVersion) loadingMore = false;
    }
  }
</script>

<SEO
  path={viewPath}
  data={{
    meta_title: viewTitle,
    meta_description: filtering
      ? `Links tagged ${data.selectedTags.join(", ")}, saved and shared by ${displayName}`
      : `Links saved and shared by ${displayName}`,
  }}
/>

<div class="feed">
  <header>
    <span class="feed-avatar" aria-hidden="true">
      {#if data.avatarUrl && !avatarFailed}
        <img
          src={data.avatarUrl}
          alt=""
          onerror={() => (avatarFailed = true)}
        />
      {:else}
        {displayName.slice(0, 1).toUpperCase()}
      {/if}
    </span>
    <h1>{displayName}’s links</h1>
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
      <a class="btn btn-black" href={`/auth/login?next=${encodeURIComponent(viewPath)}`}>Sign in to follow</a>
    {:else if data.user.username !== data.username}
      {#if !data.user.subscription?.hasAccess}
        <a class="btn btn-black" href="/billing">Subscribe to follow</a>
      {:else if following === null}
        <button class="btn" onclick={() => invalidateAll()}>Retry loading follow status</button>
      {:else}
        <button class="btn btn-black" disabled={saving} onclick={toggleFollow}>
          {#if filtering}
            {following ? "Unfollow filtered feed" : "Follow filtered feed"}
          {:else}
            {following ? "Unfollow feed" : "Follow feed"}
          {/if}
        </button>
      {/if}
      {#if followError}<span role="alert">{followError}</span>{/if}
    {/if}
    <div class="share">
      <ShareButton path={viewPath} title={viewTitle} />
    </div>
  </div>

  {#if followedViews.length > 0}
    <div class="followed-views" aria-label="Followed views on this feed">
      <span class="followed-label">Following:</span>
      <ul>
        {#each followedViews as view (view.join("\0"))}
          {@const active = viewKey(view) === currentViewKey}
          <li>
            <a
              href={tagFilterHref(feedPath, view)}
              class="followed-chip"
              class:active
              aria-current={active ? "page" : undefined}
            >
              {#if view.length === 0}
                All links
              {:else}
                {#each view as name, i (name)}{#if i > 0}<span class="sep">, </span>{/if}<TagHash /><span>{tagLabel(name)}</span>{/each}
              {/if}
            </a>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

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
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 1rem;
  }

  .feed-avatar {
    display: grid;
    place-items: center;
    flex: none;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-circle);
    background: var(--surface-subtle);
    width: 2.5rem;
    height: 2.5rem;
    overflow: hidden;
    color: var(--ink-muted);
    font-weight: 700;
    font-size: var(--fs-md);
    line-height: 1;
  }

  .feed-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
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
    margin-bottom: 1.25rem;
  }

  .followed-views {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1.75rem;
    font-size: var(--fs-sm);
  }

  .followed-label {
    color: var(--ink-muted);
    font-size: var(--fs-xs);
    font-weight: 500;
  }

  .followed-views ul {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .followed-chip {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--border-hairline);
    border-radius: 999px;
    background: var(--surface-subtle);
    padding: 0.2rem 0.65rem;
    color: var(--ink);
    font-size: var(--fs-xs);
    text-decoration: none;

    &:hover {
      border-color: var(--ink-muted);
    }

    &.active {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--surface);
    }
  }

  .followed-chip .sep {
    margin-right: 0.15rem;
    color: var(--ink-muted);
  }

  .followed-chip.active .sep {
    color: currentColor;
    opacity: 0.75;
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
