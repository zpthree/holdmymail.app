<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { SvelteSet } from "svelte/reactivity";
  import {
    searchApi,
    type SearchResponse,
    type SearchType,
  } from "$lib/api";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import SourceAvatar from "$lib/components/SourceAvatar.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { displayHostname, safeHttpUrl } from "$lib/safeUrl";
  import { linkCardImageUrl } from "$lib/youtube";
  import {
    searchEmailSenderName,
    searchLinkDescription,
    searchLinkTitle,
    searchSourceName,
    totalSearchCount,
  } from "$lib/search";
  import { auth } from "$lib/stores/auth";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";

  let { data } = $props();

  let inputValue = $state("");
  let liveResults = $state<SearchResponse | null>(null);
  let searching = $state(false);
  let searchError = $state<string | null>(null);
  let searchInput = $state<HTMLInputElement>();
  const failedImages = new SvelteSet<string>();

  $effect(() => {
    inputValue = data.query;
    liveResults = null;
    searchError = data.error;
  });

  const activeType = $derived<SearchType>(data.type);
  const results = $derived<SearchResponse>(liveResults ?? data.results);
  const activeQuery = $derived(results.query || data.query);
  const totalCount = $derived(totalSearchCount(results));
  const hasQuery = $derived(activeQuery.trim().length > 0);
  const returnFromParam = $derived(
    `?${new URLSearchParams({ from: page.url.pathname + page.url.search })}`,
  );

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let requestVersion = 0;

  function buildSearchUrl(q: string, type: SearchType): string {
    const params = new URLSearchParams();
    const trimmed = q.trim();
    if (trimmed) params.set("q", trimmed);
    if (type !== "all") params.set("type", type);
    const qs = params.toString();
    return qs ? `/search?${qs}` : "/search";
  }

  async function runSearch(q: string, type: SearchType, replaceHistory = false) {
    const trimmed = q.trim();
    const nextUrl = buildSearchUrl(trimmed, type);
    if (!trimmed) {
      requestVersion++;
      searching = false;
      liveResults = null;
      searchError = null;
      await goto(nextUrl, { replaceState: replaceHistory, keepFocus: true, noScroll: true });
      return;
    }

    const token = $auth.token ?? page.data.token;
    if (!token) {
      await goto(nextUrl, { replaceState: replaceHistory, keepFocus: true });
      return;
    }

    const version = ++requestVersion;
    searching = true;
    searchError = null;

    if (page.url.pathname + page.url.search !== nextUrl) {
      await goto(nextUrl, { replaceState: replaceHistory, keepFocus: true, noScroll: true });
    }

    try {
      const res = await searchApi.search(trimmed, token, {
        type,
        limit: type === "all" ? 15 : 50,
      });
      if (version !== requestVersion) return;
      liveResults = res;
    } catch (err) {
      if (version !== requestVersion) return;
      searchError = err instanceof Error ? err.message : "Search failed";
    } finally {
      if (version === requestVersion) {
        searching = false;
      }
    }
  }

  function handleInput() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      runSearch(inputValue, activeType, true);
    }, 240);
  }

  function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (debounceTimer) clearTimeout(debounceTimer);
    runSearch(inputValue, activeType, false);
  }

  function clearSearch() {
    if (debounceTimer) clearTimeout(debounceTimer);
    inputValue = "";
    runSearch("", activeType, true);
    searchInput?.focus();
  }

  function setType(nextType: SearchType) {
    if (debounceTimer) clearTimeout(debounceTimer);
    runSearch(inputValue, nextType, false);
  }

  function formatDate(value: string | number | undefined): string {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
    });
  }
</script>

<SEO
  path="/search"
  data={{
    meta_title: activeQuery ? `Search: ${activeQuery}` : "Search",
    meta_description: "Search your links, emails, and sources",
  }}
/>

<div class="search-page">
  <header class="page-header">
    <h1>Search</h1>
  </header>

  <form class="search-form" onsubmit={handleSubmit} role="search">
    <div class="search-input-wrap">
      <span class="search-icon" aria-hidden="true">
        <HeroIcon name="magnifying-glass" strokeWidth={1.9} />
      </span>
      <input
        bind:this={searchInput}
        bind:value={inputValue}
        oninput={handleInput}
        type="search"
        name="q"
        placeholder="Search links, emails, sources, or #tags..."
        aria-label="Search links, emails, and sources"
        autocomplete="off"
        spellcheck="false"
      />
      {#if inputValue}
        <button
          type="button"
          class="clear-btn"
          onclick={clearSearch}
          aria-label="Clear search"
        >
          <HeroIcon name="x-mark" />
        </button>
      {/if}
    </div>
    <button type="submit" class="btn btn-accent search-submit">Search</button>
  </form>

  {#if hasQuery}
    <div class="search-controls">
      <div class="filter-tabs" role="tablist" aria-label="Filter results by type">
        <button
          type="button"
          role="tab"
          aria-selected={activeType === "all"}
          class:active={activeType === "all"}
          onclick={() => setType("all")}
        >
          All
          {#if activeType === "all"}
            <span class="tab-count">{totalCount}</span>
          {/if}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeType === "sources"}
          class:active={activeType === "sources"}
          onclick={() => setType("sources")}
        >
          Sources
          {#if activeType === "all" || activeType === "sources"}
            <span class="tab-count">{results.counts.sources}</span>
          {/if}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeType === "links"}
          class:active={activeType === "links"}
          onclick={() => setType("links")}
        >
          Links
          {#if activeType === "all" || activeType === "links"}
            <span class="tab-count">{results.counts.links}</span>
          {/if}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeType === "emails"}
          class:active={activeType === "emails"}
          onclick={() => setType("emails")}
        >
          Emails
          {#if activeType === "all" || activeType === "emails"}
            <span class="tab-count">{results.counts.emails}</span>
          {/if}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeType === "documents"}
          class:active={activeType === "documents"}
          onclick={() => setType("documents")}
        >
          Notes
          {#if activeType === "all" || activeType === "documents"}
            <span class="tab-count">{results.counts.documents ?? 0}</span>
          {/if}
        </button>
      </div>

      {#if searching}
        <span class="status-text">Searching…</span>
      {/if}
    </div>
  {/if}

  {#if searchError}
    <div class="empty-state error-box" role="alert">
      <p>Search unavailable</p>
      <p class="hint">{searchError}</p>
    </div>
  {:else if !hasQuery}
    <div class="empty-state">
      <p>Search your Hold My Mail library</p>
      <p class="hint">
        Find saved links, emails, notes, and sources by title, subject, sender, domain, body text, or #tag.
      </p>
    </div>
  {:else if !searching && totalCount === 0}
    <div class="empty-state">
      <p>No results for "{activeQuery}"</p>
      <p class="hint">Try a different keyword, domain, sender name, or tag.</p>
    </div>
  {:else}
    <div class="results-stack" class:dimmed={searching}>
      {#if (activeType === "all" || activeType === "sources") && results.sources.length > 0}
        <section class="result-section" aria-labelledby="sources-heading">
          <div class="section-header">
            <h2 id="sources-heading">
              Sources <span class="section-count">{results.counts.sources}</span>
            </h2>
            {#if activeType === "all" && results.counts.sources > results.sources.length}
              <button
                type="button"
                class="see-all-btn"
                onclick={() => setType("sources")}
              >
                View all {results.counts.sources} →
              </button>
            {/if}
          </div>

          <ul class="result-list">
            {#each results.sources as sender (sender._id)}
              <li class="result-card source-card">
                <SourceAvatar
                  id={sender._id}
                  label={searchSourceName(sender)}
                  color={sender.color}
                  loading="lazy"
                  class="source-avatar"
                />
                <div class="card-body">
                  <div class="card-top">
                    <a href="/sources/{sender._id}" class="card-title">
                      {searchSourceName(sender)}
                    </a>
                  </div>
                  <p class="card-meta">{sender.email}</p>
                  {#if sender.tags && sender.tags.length > 0}
                    <div class="tag-row">
                      {#each sender.tags as tag (tag._id)}
                        <a href={tagFilterHref("/inbox", [tag.name])} class="tag">
                          <TagHash /><span>{tagLabel(tag.name)}</span>
                        </a>
                      {/each}
                    </div>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if (activeType === "all" || activeType === "links") && results.links.length > 0}
        <section class="result-section" aria-labelledby="links-heading">
          <div class="section-header">
            <h2 id="links-heading">
              Links <span class="section-count">{results.counts.links}</span>
            </h2>
            {#if activeType === "all" && results.counts.links > results.links.length}
              <button
                type="button"
                class="see-all-btn"
                onclick={() => setType("links")}
              >
                View all {results.counts.links} →
              </button>
            {/if}
          </div>

          <ul class="result-list">
            {#each results.links as link (link._id)}
              {@const safeHref = safeHttpUrl(link.url)}
              {@const safeThumb = linkCardImageUrl(link)}
              {@const showThumb = Boolean(safeThumb && !failedImages.has(`link:${link._id}`))}
              {@const desc = searchLinkDescription(link)}
              <li class="result-card link-card">
                <div class="card-body">
                  <div class="card-top">
                    <a href="/links/{link._id}" class="card-title">
                      {searchLinkTitle(link)}
                    </a>
                    {#if safeHref}
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="external-link"
                        title="Open original URL"
                        aria-label="Open {searchLinkTitle(link)} in new tab"
                      >
                        <HeroIcon name="arrow-top-right-on-square" />
                      </a>
                    {/if}
                  </div>
                  <p class="card-meta">
                    <span>{displayHostname(link.url)}</span>
                    {#if link.publishedAt || link._creationTime}
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(link.publishedAt ?? link._creationTime)}</span>
                    {/if}
                  </p>
                  {#if desc}
                    <p class="card-snippet">{desc}</p>
                  {/if}
                  {#if link.tags && link.tags.length > 0}
                    <div class="tag-row">
                      {#each link.tags as tag (tag._id)}
                        <a href={tagFilterHref("/links", [tag.name])} class="tag">
                          <TagHash /><span>{tagLabel(tag.name)}</span>
                        </a>
                      {/each}
                    </div>
                  {/if}
                </div>
                {#if showThumb}
                  <a
                    href="/links/{link._id}"
                    class="result-thumb"
                    tabindex="-1"
                    aria-hidden="true"
                  >
                    <img
                      src={safeThumb}
                      alt=""
                      loading="lazy"
                      onerror={() => failedImages.add(`link:${link._id}`)}
                    />
                  </a>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if (activeType === "all" || activeType === "emails") && results.emails.length > 0}
        <section class="result-section" aria-labelledby="emails-heading">
          <div class="section-header">
            <h2 id="emails-heading">
              Emails <span class="section-count">{results.counts.emails}</span>
            </h2>
            {#if activeType === "all" && results.counts.emails > results.emails.length}
              <button
                type="button"
                class="see-all-btn"
                onclick={() => setType("emails")}
              >
                View all {results.counts.emails} →
              </button>
            {/if}
          </div>

          <ul class="result-list">
            {#each results.emails as email (email._id)}
              {@const safeThumb = safeHttpUrl(email.previewImage)}
              {@const showThumb = Boolean(safeThumb && !failedImages.has(`email:${email._id}`))}
              <li
                class="result-card email-card"
                class:unread={!email.read}
              >
                {#if email.source?.id}
                  <SourceAvatar
                    id={email.source.id}
                    label={searchEmailSenderName(email)}
                    color={email.source.color}
                    loading="lazy"
                    class="source-avatar"
                  />
                {/if}
                <div class="card-body">
                  <div class="card-top">
                    <a
                      href="/inbox/{email._id}{returnFromParam}"
                      class="card-title"
                    >
                      {#if !email.read}
                        <span class="unread-dot" aria-label="Unread"></span>
                      {/if}
                      {email.subject || "(No subject)"}
                    </a>
                  </div>
                  <p class="card-meta">
                    <span>{searchEmailSenderName(email)}</span>
                    {#if email.date || email._creationTime}
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(email.date || email._creationTime)}</span>
                    {/if}
                  </p>
                  {#if email.snippet}
                    <p class="card-snippet">{email.snippet}</p>
                  {/if}
                  {#if email.tags && email.tags.length > 0}
                    <div class="tag-row">
                      {#each email.tags as tag (tag._id)}
                        <a href={tagFilterHref("/inbox", [tag.name])} class="tag">
                          <TagHash /><span>{tagLabel(tag.name)}</span>
                        </a>
                      {/each}
                    </div>
                  {/if}
                </div>
                {#if showThumb}
                  <a
                    href="/inbox/{email._id}{returnFromParam}"
                    class="result-thumb"
                    tabindex="-1"
                    aria-hidden="true"
                  >
                    <img
                      src={safeThumb}
                      alt=""
                      loading="lazy"
                      onerror={() => failedImages.add(`email:${email._id}`)}
                    />
                  </a>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if (activeType === "all" || activeType === "documents") && (results.documents?.length ?? 0) > 0}
        <section class="result-section" aria-labelledby="notes-heading">
          <div class="section-header">
            <h2 id="notes-heading">
              Notes <span class="section-count">{results.counts.documents ?? 0}</span>
            </h2>
            {#if activeType === "all" && (results.counts.documents ?? 0) > results.documents.length}
              <button
                type="button"
                class="see-all-btn"
                onclick={() => setType("documents")}
              >
                View all {results.counts.documents} →
              </button>
            {/if}
          </div>

          <ul class="result-list">
            {#each results.documents as doc (doc._id)}
              <li class="result-card">
                <div class="card-body">
                  <div class="card-top">
                    <a href={`/documents/${encodeURIComponent(doc._id)}`} class="card-title">
                      {doc.title}
                    </a>
                  </div>
                  <p class="card-meta">
                    <span>{doc.source.toUpperCase()}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDate(doc._creationTime)}</span>
                  </p>
                  {#if doc.snippet}
                    <p class="card-snippet">{doc.snippet}</p>
                  {/if}
                  {#if doc.tags && doc.tags.length > 0}
                    <div class="tag-row">
                      {#each doc.tags as tag (tag._id)}
                        <a href={tagFilterHref("/documents", [tag.name])} class="tag">
                          <TagHash /><span>{tagLabel(tag.name)}</span>
                        </a>
                      {/each}
                    </div>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>
  {/if}
</div>

<style>
  .search-page {
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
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

  .search-form {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 1.25rem;
  }

  .search-input-wrap {
    position: relative;
    flex: 1;
    display: flex;
    align-items: center;
  }

  .search-icon {
    position: absolute;
    left: 0.8rem;
    display: inline-flex;
    color: var(--ink-subtle);
    pointer-events: none;
    font-size: 1rem;
  }

  .search-input-wrap input {
    width: 100%;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.65rem 2.3rem 0.65rem 2.35rem;
    color: var(--ink);
    font-size: var(--fs-base);
    font-family: inherit;

    &:focus {
      outline: 2px solid var(--accent);
      outline-offset: -1px;
      border-color: var(--accent);
      box-shadow: none;
    }
  }

  .search-input-wrap input::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }

  .clear-btn {
    position: absolute;
    right: 0.45rem;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    cursor: pointer;
    border: none;
    background: transparent;
    padding: 0.3rem;
    color: var(--ink-subtle);

    &:hover {
      color: var(--ink);
    }
  }

  .search-submit {
    padding: 0.65rem 1.2rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .search-controls {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.75rem;
  }

  .filter-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .filter-tabs button {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    cursor: pointer;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.35rem 0.75rem;
    color: var(--ink-muted);
    font-weight: 500;
    font-size: var(--fs-sm);
    font-family: inherit;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      color 150ms ease;

    &:hover {
      border-color: var(--border-strong);
      color: var(--ink);
    }

    &.active {
      border-color: var(--ink);
      background: var(--ink);
      color: var(--surface);
      font-weight: 600;
    }
  }

  .tab-count {
    opacity: 0.8;
    font-size: var(--fs-xs);
    font-variant-numeric: tabular-nums;
  }

  .status-text {
    color: var(--ink-subtle);
    font-size: var(--fs-xs);
  }

  .results-stack {
    display: flex;
    flex-direction: column;
    gap: 2rem;
    transition: opacity 150ms ease;

    &.dimmed {
      opacity: 0.6;
    }
  }

  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 0.75rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.45rem;
  }

  h2 {
    margin: 0;
    display: inline-flex;
    align-items: baseline;
    gap: 0.45rem;
    font-size: var(--fs-md);
    font-weight: 700;
    letter-spacing: -0.015em;
  }

  .section-count {
    color: var(--ink-subtle);
    font-size: var(--fs-xs);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .see-all-btn {
    cursor: pointer;
    border: none;
    background: transparent;
    padding: 0;
    color: var(--ink-muted);
    font-size: var(--fs-xs);
    font-weight: 600;
    font-family: inherit;

    &:hover {
      color: var(--ink);
      text-decoration: underline;
    }
  }

  .result-list {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .result-card {
    display: flex;
    align-items: flex-start;
    gap: 0.85rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.85rem 1rem;
    transition: border-color 150ms ease;

    &:hover {
      border-color: var(--border-strong);
    }
  }

  .result-card :global(.source-avatar) {
    --avatar-size: 2rem;
    margin-top: 0.1rem;
  }

  .card-body {
    flex: 1;
    min-width: 0;
  }

  .result-thumb {
    flex-shrink: 0;
    align-self: center;
    margin-left: auto;
    width: 6.5rem;
    aspect-ratio: 16 / 10;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--surface-subtle);
    overflow: hidden;

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    @media screen and (width <= 540px) {
      width: 4.75rem;
      aspect-ratio: 4 / 3;
    }
  }

  .card-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .card-title {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--ink);
    font-weight: 600;
    font-size: var(--fs-base);
    line-height: 1.35;
    text-decoration: none;
    word-break: break-word;

    &:hover {
      text-decoration: underline;
    }
  }

  .unread-dot {
    flex-shrink: 0;
    border-radius: var(--br-circle);
    background: var(--accent-fill);
    border: 1px solid var(--ink);
    width: 0.45rem;
    height: 0.45rem;
  }

  .external-link {
    flex-shrink: 0;
    color: var(--ink-subtle);
    padding: 0.1rem;

    &:hover {
      color: var(--ink);
    }
  }

  .card-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin: 0.2rem 0 0;
    color: var(--ink-subtle);
    font-size: var(--fs-xs);
  }

  .card-snippet {
    margin: 0.4rem 0 0;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
    line-height: 1.45;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .tag-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.5rem;
  }

  .tag {
    display: inline-flex;
    align-items: center;
    gap: 0.15rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--surface-subtle);
    padding: 0.12rem 0.45rem;
    color: var(--ink-muted);
    font-size: var(--fs-xs);
    text-decoration: none;

    &:hover {
      border-color: var(--border-strong);
      color: var(--ink);
    }
  }

  @media screen and (width <= 540px) {
    .search-form {
      flex-direction: column;
    }
  }
</style>
