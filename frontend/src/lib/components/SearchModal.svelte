<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { tick } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { fade, fly } from "svelte/transition";
  import { portal } from "$lib/actions.js";
  import { searchApi, type SearchResponse } from "$lib/api";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import SourceAvatar from "$lib/components/SourceAvatar.svelte";
  import { isTopScrollLockedModal, lockModalScroll } from "$lib/modalScrollLock";
  import { displayHostname, safeHttpUrl } from "$lib/safeUrl";
  import { linkCardImageUrl } from "$lib/youtube";
  import {
    searchEmailSenderName,
    searchLinkTitle,
    searchSourceName,
    totalSearchCount,
  } from "$lib/search";
  import { auth } from "$lib/stores/auth";

  let { isOpen = $bindable(false) }: { isOpen?: boolean } = $props();

  let modalEl = $state<HTMLDivElement>();
  let inputEl = $state<HTMLInputElement>();
  let query = $state("");
  let loading = $state(false);
  let error = $state<string | null>(null);
  let results = $state<SearchResponse | null>(null);
  let activeIndex = $state(-1);
  const failedImages = new SvelteSet<string>();

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let requestVersion = 0;

  type FlatItem = {
    key: string;
    href: string;
    kind: "source" | "link" | "email" | "document";
  };

  const flatItems = $derived.by<FlatItem[]>(() => {
    if (!results) return [];
    const items: FlatItem[] = [];
    for (const s of results.sources) {
      items.push({ key: `source:${s._id}`, href: `/sources/${s._id}`, kind: "source" });
    }
    for (const l of results.links) {
      items.push({ key: `link:${l._id}`, href: `/links/${l._id}`, kind: "link" });
    }
    for (const e of results.emails) {
      items.push({
        key: `email:${e._id}`,
        href: `/inbox/${e._id}?${new URLSearchParams({ from: `/search?q=${query.trim()}` })}`,
        kind: "email",
      });
    }
    for (const d of results.documents ?? []) {
      items.push({
        key: `document:${d._id}`,
        href: `/documents/${encodeURIComponent(d._id)}`,
        kind: "document",
      });
    }
    return items;
  });

  const totalCount = $derived(totalSearchCount(results));

  $effect(() => {
    if (isOpen) {
      tick().then(() => {
        inputEl?.focus();
        inputEl?.select();
      });
    } else {
      if (debounceTimer) clearTimeout(debounceTimer);
      activeIndex = -1;
    }
  });

  function close() {
    isOpen = false;
  }

  function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      target.isContentEditable
    );
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    // Global shortcut: Cmd+K / Ctrl+K toggles search when user has access
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      const hasAccess = Boolean(
        $auth.user?.subscription?.hasAccess ??
          page.data.user?.subscription?.hasAccess,
      );
      if (!hasAccess) return;
      e.preventDefault();
      isOpen = !isOpen;
      return;
    }

    // "/" shortcut opens search when not typing in an input
    if (!isOpen && e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (isTypingTarget(e.target)) return;
      const hasAccess = Boolean(
        $auth.user?.subscription?.hasAccess ??
          page.data.user?.subscription?.hasAccess,
      );
      if (!hasAccess) return;
      e.preventDefault();
      isOpen = true;
      return;
    }

    if (!isOpen || !modalEl || !isTopScrollLockedModal(modalEl)) return;

    if (e.key === "Escape" && !e.repeat) {
      e.preventDefault();
      close();
      return;
    }

    if (e.key === "ArrowDown") {
      if (flatItems.length === 0) return;
      e.preventDefault();
      activeIndex = (activeIndex + 1) % flatItems.length;
      return;
    }

    if (e.key === "ArrowUp") {
      if (flatItems.length === 0) return;
      e.preventDefault();
      activeIndex = activeIndex <= 0 ? flatItems.length - 1 : activeIndex - 1;
      return;
    }

    if (e.key === "Enter" && activeIndex >= 0 && flatItems[activeIndex]) {
      e.preventDefault();
      const target = flatItems[activeIndex];
      close();
      goto(target.href);
    }
  }

  async function fetchResults(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) {
      requestVersion++;
      loading = false;
      error = null;
      results = null;
      activeIndex = -1;
      return;
    }

    const token = $auth.token ?? page.data.token;
    if (!token) return;

    const version = ++requestVersion;
    loading = true;
    error = null;

    try {
      const res = await searchApi.search(trimmed, token, { limit: 5 });
      if (version !== requestVersion) return;
      results = res;
      activeIndex = -1;
    } catch (err) {
      if (version !== requestVersion) return;
      error = err instanceof Error ? err.message : "Search failed";
    } finally {
      if (version === requestVersion) {
        loading = false;
      }
    }
  }

  function handleInput() {
    if (debounceTimer) clearTimeout(debounceTimer);
    if (!query.trim()) {
      fetchResults("");
      return;
    }
    debounceTimer = setTimeout(() => {
      fetchResults(query);
    }, 180);
  }

  function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (activeIndex >= 0 && flatItems[activeIndex]) {
      const target = flatItems[activeIndex];
      close();
      goto(target.href);
      return;
    }
    const trimmed = query.trim();
    close();
    goto(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  function openResult(href: string) {
    close();
    goto(href);
  }

  function itemIndex(key: string): number {
    return flatItems.findIndex((i) => i.key === key);
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if isOpen}
  <div
    role="dialog"
    aria-modal="true"
    aria-label="Search Hold My Mail"
    class="search-dialog"
    bind:this={modalEl}
    use:lockModalScroll
    use:portal={"modals"}
  >
    <div
      class="search-backdrop"
      aria-hidden="true"
      onclick={close}
      transition:fade={{ duration: 120 }}
    ></div>

    <div
      class="search-panel"
      transition:fly={{ y: -12, duration: 150 }}
    >
      <form class="palette-header" onsubmit={handleSubmit} role="search">
        <span class="palette-icon" aria-hidden="true">
          <HeroIcon name="magnifying-glass" strokeWidth={1.9} />
        </span>
        <input
          bind:this={inputEl}
          bind:value={query}
          oninput={handleInput}
          type="search"
          placeholder="Search links, emails, sources, or #tags..."
          aria-label="Search links, emails, and sources"
          autocomplete="off"
          spellcheck="false"
        />
        {#if query}
          <button
            type="button"
            class="icon-btn"
            onclick={() => {
              query = "";
              fetchResults("");
              inputEl?.focus();
            }}
            aria-label="Clear search"
          >
            <HeroIcon name="x-mark" />
          </button>
        {/if}
        <button
          type="button"
          class="esc-btn"
          onclick={close}
          aria-label="Close search"
        >
          Esc
        </button>
      </form>

      <div class="palette-body">
        {#if error}
          <p class="palette-state">{error}</p>
        {:else if !query.trim()}
          <p class="palette-state">
            Type to search across your saved links, emails, notes, and sources.
          </p>
        {:else if loading && !results}
          <p class="palette-state">Searching…</p>
        {:else if results && totalCount === 0}
          <p class="palette-state">No matches for "{query.trim()}".</p>
        {:else if results}
          {#if results.sources.length > 0}
            <div class="palette-group">
              <div class="group-label">
                <span>Sources</span>
                <span class="group-count">{results.counts.sources}</span>
              </div>
              <ul>
                {#each results.sources as sender (sender._id)}
                  {@const idx = itemIndex(`source:${sender._id}`)}
                  <li>
                    <a
                      href="/sources/{sender._id}"
                      class="palette-item"
                      class:highlighted={idx === activeIndex}
                      onmouseenter={() => (activeIndex = idx)}
                      onclick={(e) => {
                        e.preventDefault();
                        openResult(`/sources/${sender._id}`);
                      }}
                    >
                      <SourceAvatar
                        id={sender._id}
                        label={searchSourceName(sender)}
                        color={sender.color}
                        class="mini-avatar"
                      />
                      <span class="item-text">
                        <span class="item-title">{searchSourceName(sender)}</span>
                        <span class="item-sub">{sender.email}</span>
                      </span>
                    </a>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          {#if results.links.length > 0}
            <div class="palette-group">
              <div class="group-label">
                <span>Links</span>
                <span class="group-count">{results.counts.links}</span>
              </div>
              <ul>
                {#each results.links as link (link._id)}
                  {@const idx = itemIndex(`link:${link._id}`)}
                  {@const safeThumb = linkCardImageUrl(link)}
                  {@const showThumb = Boolean(safeThumb && !failedImages.has(`link:${link._id}`))}
                  <li>
                    <a
                      href="/links/{link._id}"
                      class="palette-item"
                      class:highlighted={idx === activeIndex}
                      onmouseenter={() => (activeIndex = idx)}
                      onclick={(e) => {
                        e.preventDefault();
                        openResult(`/links/${link._id}`);
                      }}
                    >
                      <span class="item-text">
                        <span class="item-title">
                          {searchLinkTitle(link)}
                        </span>
                        <span class="item-sub">{displayHostname(link.url)}</span>
                      </span>
                      {#if showThumb}
                        <span class="palette-thumb" aria-hidden="true">
                          <img
                            src={safeThumb}
                            alt=""
                            loading="lazy"
                            onerror={() => failedImages.add(`link:${link._id}`)}
                          />
                        </span>
                      {/if}
                    </a>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          {#if results.emails.length > 0}
            <div class="palette-group">
              <div class="group-label">
                <span>Emails</span>
                <span class="group-count">{results.counts.emails}</span>
              </div>
              <ul>
                {#each results.emails as email (email._id)}
                  {@const idx = itemIndex(`email:${email._id}`)}
                  {@const href = `/inbox/${email._id}?${new URLSearchParams({ from: `/search?q=${query.trim()}` })}`}
                  {@const safeThumb = safeHttpUrl(email.previewImage)}
                  {@const showThumb = Boolean(safeThumb && !failedImages.has(`email:${email._id}`))}
                  <li>
                    <a
                      {href}
                      class="palette-item"
                      class:highlighted={idx === activeIndex}
                      onmouseenter={() => (activeIndex = idx)}
                      onclick={(e) => {
                        e.preventDefault();
                        openResult(href);
                      }}
                    >
                      <span class="item-text">
                        <span class="item-title">
                          {email.subject || "(No subject)"}
                        </span>
                        <span class="item-sub">
                          {searchEmailSenderName(email)}
                          {#if email.snippet}
                            · {email.snippet}
                          {/if}
                        </span>
                      </span>
                      {#if showThumb}
                        <span class="palette-thumb" aria-hidden="true">
                          <img
                            src={safeThumb}
                            alt=""
                            loading="lazy"
                            onerror={() => failedImages.add(`email:${email._id}`)}
                          />
                        </span>
                      {/if}
                    </a>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          {#if (results.documents?.length ?? 0) > 0}
            <div class="palette-group">
              <div class="group-label">
                <span>Notes</span>
                <span class="group-count">{results.counts.documents ?? 0}</span>
              </div>
              <ul>
                {#each results.documents as doc (doc._id)}
                  {@const idx = itemIndex(`document:${doc._id}`)}
                  {@const href = `/documents/${encodeURIComponent(doc._id)}`}
                  <li>
                    <a
                      {href}
                      class="palette-item"
                      class:highlighted={idx === activeIndex}
                      onmouseenter={() => (activeIndex = idx)}
                      onclick={(e) => {
                        e.preventDefault();
                        openResult(href);
                      }}
                    >
                      <span class="item-text">
                        <span class="item-title">{doc.title}</span>
                        {#if doc.snippet}
                          <span class="item-sub">{doc.snippet}</span>
                        {/if}
                      </span>
                    </a>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
        {/if}
      </div>

      <div class="palette-footer">
        <span class="kbd-hints">
          <kbd>↑</kbd><kbd>↓</kbd> navigate · <kbd>↵</kbd> open
        </span>
        {#if query.trim()}
          <a
            href="/search?q={encodeURIComponent(query.trim())}"
            class="view-all-link"
            onclick={(e) => {
              e.preventDefault();
              openResult(`/search?q=${encodeURIComponent(query.trim())}`);
            }}
          >
            View all results →
          </a>
        {:else}
          <a
            href="/search"
            class="view-all-link"
            onclick={(e) => {
              e.preventDefault();
              openResult("/search");
            }}
          >
            Open search page →
          </a>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .search-dialog {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding: clamp(1rem, 8vh, 5rem) 1rem 1rem;
  }

  .search-backdrop {
    position: fixed;
    inset: 0;
    background: var(--modal-backdrop, rgba(0, 0, 0, 0.45));
    backdrop-filter: blur(3px);
  }

  .search-panel {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 600px;
    max-height: min(75vh, 620px);
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.28);
    overflow: hidden;
  }

  .palette-header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding: 0.7rem 0.85rem;
  }

  .palette-icon {
    display: inline-flex;
    color: var(--ink-subtle);
    font-size: 1.05rem;
  }

  .palette-header input {
    flex: 1;
    min-width: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    padding: 0.2rem 0;
    color: var(--ink);
    font-size: var(--fs-base);
    font-family: inherit;

    &:focus {
      outline: none;
      box-shadow: none;
    }
  }

  .palette-header input::-webkit-search-cancel-button {
    -webkit-appearance: none;
    appearance: none;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    border: none;
    background: transparent;
    padding: 0.25rem;
    color: var(--ink-subtle);

    &:hover {
      color: var(--ink);
    }
  }

  .esc-btn {
    cursor: pointer;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--surface-subtle);
    padding: 0.18rem 0.45rem;
    color: var(--ink-subtle);
    font-size: 0.72rem;
    font-family: inherit;

    &:hover {
      border-color: var(--border-strong);
      color: var(--ink);
    }
  }

  .palette-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.5rem 0;
  }

  .palette-state {
    margin: 0;
    padding: 2rem 1.25rem;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
    text-align: center;
  }

  .palette-group + .palette-group {
    margin-top: 0.5rem;
    border-top: 1px solid var(--border-hairline);
    padding-top: 0.5rem;
  }

  .group-label {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.3rem 0.95rem;
    color: var(--ink-subtle);
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .group-count {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .palette-group ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .palette-item {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.55rem 0.95rem;
    color: var(--ink);
    text-decoration: none;

    &.highlighted {
      background: var(--accent-fill);
      color: var(--on-accent);

      .item-sub {
        color: color-mix(in srgb, var(--on-accent) 72%, transparent);
      }
    }
  }

  .palette-item :global(.mini-avatar) {
    --avatar-size: 1.5rem;
  }

  .item-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
  }

  .item-title {
    font-size: var(--fs-sm);
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .item-sub {
    color: var(--ink-subtle);
    font-size: var(--fs-xs);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .palette-thumb {
    flex-shrink: 0;
    margin-left: auto;
    width: 3.5rem;
    height: 2.25rem;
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
  }

  .palette-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    border-top: 1px solid var(--border-hairline);
    background: var(--surface-subtle);
    padding: 0.55rem 0.95rem;
    font-size: var(--fs-xs);
  }

  .kbd-hints {
    color: var(--ink-subtle);
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;

    @media screen and (width <= 540px) {
      display: none;
    }
  }

  kbd {
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.05rem 0.3rem;
    font-size: 0.7rem;
    font-family: inherit;
    color: var(--ink-muted);
  }

  .view-all-link {
    margin-left: auto;
    color: var(--ink);
    font-weight: 600;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  @media (max-width: 767px) {
    .search-dialog {
      align-items: stretch;
      padding: 0;
    }

    .search-panel {
      border: 0;
      border-radius: 0;
      box-shadow: none;
      max-width: none;
      height: 100%;
      max-height: none;
    }

    .palette-header {
      padding-top: max(0.7rem, env(safe-area-inset-top));
    }

    .palette-footer {
      padding-bottom: max(0.55rem, env(safe-area-inset-bottom));
    }
  }
</style>
