<script lang="ts">
  import { auth } from "$lib/stores/auth";
  import { digestApi, type Digest } from "$lib/api";
  import { cardColor } from "$lib/cardColor";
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

  let stampMonth = $derived(new Intl.DateTimeFormat(undefined, {
    month: "short",
    timeZone: userTimeZone,
  }));

  let stampDay = $derived(new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    timeZone: userTimeZone,
  }));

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
            <li class="digest-card" style:--stamp-color={cardColor(digest._id)}>
              <a href="/digests/{digest._id}" class="digest-item">
                <div class="card-top">
                  <span class="email-count">
                    {digest.emailCount} {digest.emailCount === 1 ? "email" : "emails"}
                  </span>
                  <time
                    class="date-stamp"
                    datetime={new Date(digest.sentAt).toISOString()}
                  >
                    <span>{stampMonth.format(digest.sentAt)}</span>
                    <strong>{stampDay.format(digest.sentAt)}</strong>
                  </time>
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
    min-width: 0;
    container-type: inline-size;
  }

  .digest-item {
    --envelope-ink: light-dark(#302c25, #f5eddf);
    --stripe-gap: light-dark(#f8f2e6, #776b5d);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.5rem;
    box-sizing: border-box;
    aspect-ratio: 4 / 3;
    padding: clamp(0.75rem, 5cqi, 1.75rem);
    border: 4px solid transparent;
    border-radius: 3px;
    background:
      linear-gradient(115deg, light-dark(#fffcf3, #3b342c), light-dark(#f4eddd, #302a24)) padding-box,
      repeating-linear-gradient(135deg, #a25048 0 9px, var(--stripe-gap) 9px 18px, #435a72 18px 27px, var(--stripe-gap) 27px 36px) border-box;
    box-shadow: 0 1px 4px #34251533;
    color: var(--envelope-ink);
    text-decoration: none;

    &:hover {
      color: var(--envelope-ink);
      box-shadow: 0 3px 10px #34251540;
    }

    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      transition: transform 180ms ease, box-shadow 180ms ease;

      &:hover {
        transform: scale(1.025);
      }
    }

    &:focus-visible {
      outline: 3px solid var(--accent);
      outline-offset: 3px;
    }
  }

  .card-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 0.4rem;
    font-family: ui-monospace, monospace;
    font-size: var(--fs-xs);
  }

  .email-count {
    padding-top: 0.25rem;
    font-weight: 700;
    text-transform: uppercase;
  }

  .date-stamp {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.15rem;
    box-sizing: border-box;
    width: max-content;
    min-width: 3.2rem;
    aspect-ratio: 1;
    padding: 0.25rem;
    font-size: 0.65rem;
    line-height: 1;
    border: 2px dotted #fffaf0;
    outline: 1px solid var(--stamp-color);
    background: var(--stamp-color);
    color: white;

    strong {
      font-size: 1.4rem;
      white-space: nowrap;
    }
  }

  .subject {
    display: -webkit-box;
    margin: 0;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: inherit;
    font-weight: 600;
    font-family: var(--font-body);
    font-size: clamp(1.15rem, 7cqi, 2rem);
    line-height: 1.2;
    overflow-wrap: anywhere;
    letter-spacing: -0.015em;
  }

  .card-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    border-top: 1px solid light-dark(#c8bfad, #776b5d);
    padding-top: 0.5rem;
  }

  .card-time {
    font-family: ui-monospace, monospace;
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
