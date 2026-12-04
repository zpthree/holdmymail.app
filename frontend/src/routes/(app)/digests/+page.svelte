<script lang="ts">
  import { auth } from "$lib/stores/auth";
  import { digestApi, type Digest } from "$lib/api";
  import { PAGE_SIZE } from "$lib/constants";
  import SEO from "$lib/components/SEO.svelte";

  let { data } = $props();

  // Paginated state (seeded from initial load, then mutated by loadMore)
  let extraDigests = $state<Digest[]>([]);
  let cursor = $state<string | null>(null);
  let hasMore = $state(false);
  let loadingMore = $state(false);
  let pageInit = $state(false);

  $effect(() => {
    if (!pageInit) {
      cursor = data.cursor;
      hasMore = data.hasMore;
      pageInit = true;
    }
  });

  let digests = $derived.by<Digest[]>(() => {
    if (extraDigests.length === 0) return data.digests;
    const seen = new Set(data.digests.map((d) => d._id));
    const unique = extraDigests.filter((d) => !seen.has(d._id));
    return [...data.digests, ...unique];
  });

  async function loadMore() {
    if (!$auth.token || !cursor || loadingMore) return;
    loadingMore = true;
    try {
      const result = await digestApi.listPaginated(
        $auth.token,
        PAGE_SIZE,
        cursor,
      );
      extraDigests = [...extraDigests, ...result.items];
      cursor = result.hasMore ? result.cursor : null;
      hasMore = result.hasMore;
    } catch (err) {
      console.error("Failed to load more:", err);
    } finally {
      loadingMore = false;
    }
  }

  type MonthGroup = { label: string; digests: Digest[] };

  let userTimeZone = $derived($auth.user?.timezone || undefined);
  let grouped = $derived<MonthGroup[]>(groupByMonth(digests, userTimeZone));

  function groupByMonth(digests: Digest[], timeZone?: string): MonthGroup[] {
    const groups = new Map<string, Digest[]>();

    for (const digest of digests) {
      const date = new Date(digest.sentAt);
      const key = date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        timeZone,
      });

      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(digest);
    }

    return Array.from(groups.entries()).map(([label, digests]) => ({
      label,
      digests,
    }));
  }

  function editionLabel(subject: string): string {
    const match = subject.match(/\b(Daily|Weekly|Monthly|Biweekly)\b/i);
    return match ? `${match[1]} Edition` : "Special Edition";
  }

  function formatDateline(ts: number): string {
    return new Date(ts).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: userTimeZone,
    });
  }

  function formatTime(ts: number): string {
    return new Date(ts).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: userTimeZone,
    });
  }
</script>

<SEO
  path="/digests"
  data={{
    meta_title: "Digests",
    meta_description: "View your email digests",
  }}
/>

<div class="digest-list">
  <header class="archive-header">
    <h1>Digests</h1>
    {#if digests.length > 0}
      <span class="archive-meta">
        {digests.length}{hasMore ? "+" : ""}
        {digests.length === 1 && !hasMore ? "Edition" : "Editions"}
      </span>
    {/if}
  </header>

  {#if digests.length === 0}
    <div class="empty">
      <p>No editions yet</p>
      <p class="hint">
        When your scheduled emails are delivered, your digest will appear here
      </p>
    </div>
  {:else}
    {#each grouped as group (group.label)}
      <section class="month-group">
        <div class="month-header">
          <h2 class="month-label">{group.label}</h2>
          <span class="month-count">
            {group.digests.length}
            {group.digests.length === 1 ? "edition" : "editions"}
          </span>
        </div>
        <ul class="digests">
          {#each group.digests as digest (digest._id)}
            <li class="digest-card">
              <a href="/digests/{digest._id}" class="digest-item">
                <div class="paper-head">
                  <div class="paper-masthead">
                    <span class="edition-label">{editionLabel(digest.subject)}</span>
                    <span class="story-count">
                      {digest.emailCount}
                      {digest.emailCount === 1 ? "story" : "stories"}
                    </span>
                  </div>
                  <div class="paper-dateline">
                    {formatDateline(digest.sentAt)}
                  </div>
                </div>

                <div class="paper-body">
                  <h3 class="subject">{digest.subject}</h3>

                  <div class="paper-columns" aria-hidden="true">
                    <div class="col-lead">
                      <span class="line w-92"></span>
                      <span class="line w-100"></span>
                      <span class="line w-76"></span>
                    </div>
                    <div class="col-rail">
                      <span class="line w-85"></span>
                      <span class="line w-100"></span>
                      <span class="line w-60"></span>
                    </div>
                  </div>
                </div>

                <div class="card-footer">
                  <span class="card-time">{formatTime(digest.sentAt)}</span>
                  <span class="card-cta" aria-hidden="true">
                    Read edition
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke-width="2"
                      stroke="currentColor"
                    >
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3"
                      />
                    </svg>
                  </span>
                </div>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/each}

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
  .digest-list {
    --rule-heavy: var(--ink);
    --rule-dark: light-dark(#2b2b2b, #8a8a94);
    --rule-soft: light-dark(#b0ada4, #4c4c54);
    --paper-surface: light-dark(#fbfaf6, #212125);
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2.5rem) 3.5rem;
    max-width: var(--shell-width);
  }

  .archive-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    margin-bottom: 2rem;
    border-bottom: 4px double var(--rule-heavy);
    padding-bottom: 0.85rem;
  }

  h1 {
    margin: 0;
    font-family: var(--font-body);
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
  }

  .archive-meta {
    color: var(--ink-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .empty {
    border: 1px solid var(--rule-dark);
    border-top: 3px solid var(--rule-heavy);
    border-radius: 2px;
    background-color: var(--paper-surface);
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

  .month-group {
    margin-bottom: 2.75rem;
  }

  .month-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    margin-bottom: 1.25rem;
    border-bottom: 2px solid var(--rule-heavy);
    padding-bottom: 0.4rem;
  }

  .month-label {
    margin: 0;
    color: var(--ink);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 700;
    font-size: 0.8rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .month-count {
    color: var(--ink-subtle);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 500;
    font-size: 0.72rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .digests {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.4rem;
    margin: 0;
    padding: 0;
    width: 100%;
    list-style: none;

    @media (min-width: 640px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (min-width: 960px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.5rem;
    }
  }

  .digest-card {
    min-width: 0;
    container-type: inline-size;
  }

  .digest-item {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.85rem;
    box-sizing: border-box;
    min-height: 16.5rem;
    height: 100%;
    padding: clamp(0.85rem, 5cqi, 1.3rem);
    border: 1px solid var(--rule-dark);
    border-radius: 1px;
    background-color: var(--paper-surface);
    background-image: url("/newsprint-texture.svg");
    background-repeat: repeat;
    background-size: 400px 400px;
    box-shadow:
      4px 4px 0 -1px var(--bg-color),
      4px 4px 0 0 var(--rule-soft);
    color: var(--ink);
    text-decoration: none;

    &:hover {
      color: var(--ink);
      border-color: var(--rule-heavy);
      box-shadow:
        6px 6px 0 -1px var(--bg-color),
        6px 6px 0 0 var(--rule-dark);
    }

    &:hover .subject,
    &:focus-visible .subject {
      text-decoration: underline;
      text-underline-offset: 0.14em;
    }

    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      transition:
        transform 160ms ease,
        box-shadow 160ms ease,
        border-color 160ms ease;

      &:hover {
        transform: translate(-2px, -2px);
      }

      &:hover .card-cta svg {
        transform: translateX(2px);
      }
    }

    &:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 3px;
    }
  }

  .paper-head {
    display: flex;
    flex-direction: column;
  }

  .paper-masthead {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.5rem;
    border-top: 2.5px solid var(--rule-heavy);
    border-bottom: 1px solid var(--rule-dark);
    padding: 0.35rem 0;
    color: var(--ink-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.66rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .story-count {
    white-space: nowrap;
  }

  .paper-dateline {
    border-bottom: 3px double var(--rule-heavy);
    padding: 0.35rem 0;
    color: var(--ink);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.07em;
    text-align: center;
    text-transform: uppercase;
  }

  .paper-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.9rem;
  }

  .subject {
    display: -webkit-box;
    margin: 0;
    padding-bottom: 0.14em;
    line-clamp: 4;
    -webkit-line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: var(--ink);
    font-weight: 700;
    font-family: var(--font-body);
    font-size: clamp(1.2rem, 6.8cqi, 1.55rem);
    line-height: 1.3;
    overflow-wrap: anywhere;
    letter-spacing: -0.02em;
  }

  .paper-columns {
    display: grid;
    grid-template-columns: 1.45fr 1fr;
    gap: 0.65rem;
    border-top: 1px solid var(--rule-soft);
    padding-top: 0.55rem;
  }

  .col-lead,
  .col-rail {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .col-rail {
    border-left: 1px solid var(--rule-soft);
    padding-left: 0.65rem;
  }

  .line {
    display: block;
    height: 2px;
    background: var(--rule-soft);
    opacity: 0.45;
  }

  .w-100 {
    width: 100%;
  }

  .w-92 {
    width: 92%;
  }

  .w-85 {
    width: 85%;
  }

  .w-76 {
    width: 76%;
  }

  .w-60 {
    width: 60%;
  }

  .card-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    border-top: 1px solid var(--rule-dark);
    padding-top: 0.5rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.7rem;
  }

  .card-time {
    color: var(--ink-muted);
    letter-spacing: 0.04em;
  }

  .card-cta {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    color: var(--ink);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;

    svg {
      transition: transform 160ms ease;
      width: 0.8rem;
      height: 0.8rem;
    }
  }

  .load-more {
    display: flex;
    justify-content: center;
    padding: 1.5rem 0 0;
  }
</style>
