<script lang="ts">
  import { auth } from "$lib/stores/auth";
  import { digestApi, type Digest } from "$lib/api";
  import { PAGE_SIZE } from "$lib/constants";
  import SEO from "$lib/components/SEO.svelte";

  import { cardColor } from "$lib/cardColor";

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

  function formatDate(ts: number): string {
    return new Date(ts).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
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
  <header>
    <h1>Digests</h1>
  </header>

  {#if digests.length === 0}
    <div class="empty">
      <p>No digests yet</p>
      <p class="hint">
        When your scheduled emails are delivered, a digest will appear here
      </p>
    </div>
  {:else}
    {#each grouped as group (group.label)}
      <section class="month-group">
        <div class="month-header">
          <h2 class="month-label">{group.label}</h2>
          <span class="month-count">
            {group.digests.length}
            {group.digests.length === 1 ? "digest" : "digests"}
          </span>
        </div>
        <ul class="digests">
          {#each group.digests as digest (digest._id)}
            <li
              class="digest-card"
              style:background-color={cardColor(digest._id)}
            >
              <a href="/digests/{digest._id}" class="digest-item">
                <div class="card-top">
                  <time
                    class="card-date"
                    datetime={new Date(digest.sentAt).toISOString()}
                  >
                    {formatDate(digest.sentAt)}
                  </time>
                  <span class="email-badge">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke-width="1.75"
                      stroke="currentColor"
                      aria-hidden="true"
                    >
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"
                      />
                    </svg>
                    {digest.emailCount}
                    {digest.emailCount === 1 ? "email" : "emails"}
                  </span>
                </div>

                <h3 class="subject">{digest.subject}</h3>

                <div class="card-footer">
                  <span class="card-time">{formatTime(digest.sentAt)}</span>
                  <span class="card-cta" aria-hidden="true">
                    Read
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
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2.5rem) 3.5rem;
    max-width: var(--shell-width);
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1.75rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 1rem;
  }

  h1 {
    margin: 0;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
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

  .month-group {
    margin-bottom: 2.5rem;
  }

  .month-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    margin-bottom: 0.9rem;
  }

  .month-label {
    margin: 0;
    color: light-dark(#000, var(--ink));
    font-weight: 700;
    font-size: var(--fs-xs);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .month-count {
    color: var(--ink-subtle);
    font-weight: 500;
    font-size: var(--fs-xs);
  }

  .digests {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.15rem;
    margin: 0;
    padding: 0;
    width: 100%;
    list-style: none;

    @media (min-width: 640px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (min-width: 960px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.25rem;
    }
  }

  .digest-card {
    display: flex;
    position: relative;
    color: #fff;
    transition:
      border-color 180ms ease,
      box-shadow 180ms ease,
      transform 180ms ease;
    box-sizing: border-box;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-xl);
    aspect-ratio: 1;
    width: 100%;
    overflow: hidden;

    &:hover {
      transform: scale(1.025);
      box-shadow:
        0 14px 28px -18px rgba(0, 0, 0, 0.2),
        0 4px 10px -6px rgba(0, 0, 0, 0.06);
    }

    &:focus-within {
      box-shadow: 0 0 0 3px var(--accent-ring);
      border-color: var(--accent);
    }
  }

  .digest-item {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.9rem;
    padding: 1.25rem 1.3rem 1.1rem;
    min-width: 0;
    color: inherit;
    text-decoration: none;

    &:hover {
      color: inherit;
    }

    &:focus-visible {
      outline: none;
    }
  }

  .card-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
  }

  .card-date {
    padding: 0.2rem 0.5rem;
    border-radius: var(--br-sm);
    background: var(--surface-subtle);
    color: light-dark(#000, var(--ink));
    font-weight: 600;
    font-size: var(--fs-xs);
    letter-spacing: 0.01em;
  }

  .email-badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.35rem;
    transition:
      background-color 180ms ease,
      border-color 180ms ease,
      color 180ms ease;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background: rgb(0 0 0 / 15%);
    padding: 0.2rem 0.6rem;
    font-weight: 600;
    font-size: var(--fs-xs);
    line-height: 1.3;
    white-space: nowrap;

    svg {
      width: 0.85rem;
      height: 0.85rem;
    }
  }

  .digest-card:hover .email-badge,
  .digest-card:focus-within .email-badge {
    border-color: currentColor;
    background: rgb(0 0 0 / 24%);
  }

  .subject {
    display: -webkit-box;
    margin: 1rem 0 0;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: inherit;
    font-weight: 600;
    font-size: clamp(1.5rem, 2.5vw, 1.875rem);
    line-height: 1.2;
    overflow-wrap: anywhere;
    letter-spacing: -0.015em;
  }

  .card-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-top: auto;
    border-top: 1px solid rgb(255 255 255 / 35%);
    padding-top: 0.85rem;
  }

  .card-time {
    font-size: var(--fs-xs);
  }

  .card-cta {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    transition: color 180ms ease;
    font-weight: 600;
    font-size: var(--fs-xs);

    svg {
      width: 0.85rem;
      height: 0.85rem;
    }
  }

  .load-more {
    display: flex;
    justify-content: center;
    padding: 1.5rem 0 0;
  }
</style>
