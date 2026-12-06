<script lang="ts">
  import ActiveTagChips from "$lib/components/ActiveTagChips.svelte";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import LoadMoreButton from "$lib/components/LoadMoreButton.svelte";
  import { emailApi, type Email } from "$lib/api";
  import { auth } from "$lib/stores/auth";
  import { activeEmailTransitionId } from "$lib/stores/emailTransition";
  import { invalidateCachedEmails } from "$lib/stores/emailCache";
  import { page } from "$app/state";
  import { goto, invalidateAll } from "$app/navigation";
  import { PAGE_SIZE } from "$lib/constants";
  import { createPaginatedList } from "$lib/pagination.svelte";
  import { createSelection } from "$lib/selection.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import TagFilter from "$lib/components/TagFilter.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { applyTagFilter, tagFilterHref, tagLabel } from "$lib/tagFilter";

  let { data } = $props();

  const selection = createSelection();
  let deleting = $state(false);

  const list = createPaginatedList<Email>({
    initialItems: () => data.emails,
    initialCursor: () => data.cursor,
    initialHasMore: () => data.hasMore,
    resetDeps: () => data.selectedTags,
    onReset: () => selection.clear(),
    canLoadMore: () => Boolean($auth.token),
    fetchPage: (cursor) =>
      emailApi.listPaginated(
        $auth.token!,
        PAGE_SIZE,
        cursor,
        undefined,
        [...data.selectedTags],
      ),
  });

  let filtering = $derived(data.selectedTags.length > 0);

  type Filter = "confirmations" | "all";
  let filter = $derived<Filter>(
    filtering || page.url.searchParams.get("filter") === "all"
      ? "all"
      : "confirmations",
  );
  let returnQuery = $derived(
    filter === "all" || filtering
      ? "?" + new URLSearchParams({ from: page.url.pathname + page.url.search })
      : "",
  );

  function setFilter(next: Filter) {
    selection.clear();
    const url = new URL(page.url);
    url.searchParams.delete("tag");
    if (next === "all") url.searchParams.set("filter", "all");
    else url.searchParams.delete("filter");
    return goto(url, { replaceState: true, noScroll: true, keepFocus: true });
  }

  function handleTagChange(names: string[]) {
    if (names.length > 0) {
      return applyTagFilter("/inbox", names);
    }
    return goto(filter === "all" ? "/inbox?filter=all" : "/inbox", {
      keepFocus: true,
      noScroll: true,
      replaceState: true,
    });
  }

  let filteredEmails = $derived(
    !filtering && filter === "confirmations"
      ? list.items.filter((e) => /confirm/i.test(e.subject || ""))
      : list.items,
  );

  type DateGroup = { month: string; day: string; emails: Email[] };

  let grouped = $derived<DateGroup[]>(groupByDate(filteredEmails));

  async function bulkDelete() {
    if (!$auth.token || !selection.hasAny) return;
    if (
      !confirm(`Delete ${selection.size} email${selection.size > 1 ? "s" : ""}?`)
    )
      return;

    deleting = true;
    try {
      const ids = selection.ids();
      await emailApi.bulkDelete(ids, $auth.token);
      invalidateCachedEmails(ids);
      selection.clear();
      await invalidateAll();
    } catch (err) {
      console.error("Bulk delete failed:", err);
    } finally {
      deleting = false;
    }
  }

  function groupByDate(emails: Email[]): DateGroup[] {
    const tz = $auth.user?.timezone || undefined;
    const groups = new Map<string, Email[]>();

    for (const email of emails) {
      const date = new Date(email.date);
      const key = date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone: tz,
      });

      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(email);
    }

    return Array.from(groups.entries()).map(([key, emails]) => {
      const date = new Date(emails[0].date);
      const month = date
        .toLocaleDateString("en-US", { month: "short", timeZone: tz })
        .toUpperCase();
      const day = date.toLocaleDateString("en-US", {
        day: "numeric",
        timeZone: tz,
      });

      return { month, day, emails };
    });
  }
</script>

<SEO
  path={filtering ? tagFilterHref("/inbox", data.selectedTags) : "/inbox"}
  data={{
    meta_title: filtering
      ? `Inbox · ${data.selectedTags.join(", ")}`
      : "Inbox",
    meta_description: filtering
      ? `Emails tagged ${data.selectedTags.join(", ")}`
      : "Manage your emails",
  }}
/>

<div class="mail-list">
  <header>
    <h1>Inbox</h1>
    <div class="header-controls">
      <div class="filter-tabs">
        <button
          class="filter-tab"
          class:active={!filtering && filter === "confirmations"}
          onclick={() => setFilter("confirmations")}
        >
          Confirmations
        </button>
        <button
          class="filter-tab"
          class:active={!filtering && filter === "all"}
          onclick={() => setFilter("all")}
        >
          All
        </button>
      </div>
      {#if data.tags.length > 0 || filtering}
        <TagFilter
          tags={data.tags}
          selected={data.selectedTags}
          onchange={handleTagChange}
          align="right"
          showChips={false}
        />
      {/if}
      {#if filteredEmails.length > 0}
        <div class="bulk-actions">
          {#if selection.active}
            <button
              class="btn btn-white btn-sm"
              onclick={() => selection.toggleAll(filteredEmails.map((e) => e._id))}
            >
              {selection.size === filteredEmails.length
                ? "Deselect All"
                : "Select All"}
            </button>
            {#if selection.hasAny}
              <button
                class="btn btn-accent btn-sm"
                onclick={bulkDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting…" : `Delete (${selection.size})`}
              </button>
            {/if}
            <button class="btn btn-white btn-sm" onclick={selection.exit}>Cancel</button
            >
          {:else}
            <button class="btn btn-white btn-sm" onclick={selection.enter}>Select</button
            >
          {/if}
        </div>
      {/if}
    </div>
  </header>

  <ActiveTagChips
    selected={data.selectedTags}
    onremove={(name) =>
      handleTagChange(data.selectedTags.filter((n) => n !== name))}
    onclear={() => handleTagChange([])}
    class="active-tags"
  />

  {#if filteredEmails.length === 0}
    <div class="empty-state">
      {#if filtering}
        <p>
          No emails with {data.selectedTags.length > 1 ? "these tags" : "this tag"}
        </p>
        <p class="hint"><a href="/inbox?filter=all">Show all emails</a></p>
      {:else}
        <p>
          {filter === "confirmations"
            ? "No confirmation emails"
            : "No emails yet"}
        </p>
        <p class="hint">
          {filter === "confirmations"
            ? 'Emails with "confirm" in the subject will appear here'
            : "Emails sent to your @inbox.holdmymail.app address will appear here"}
        </p>
      {/if}
    </div>
  {:else}
    {#each grouped as group}
      <section class="date-group">
        <h2 class="date-label">
          <span class="month">{group.month}</span>
          <span class="day">{group.day}</span>
        </h2>
        <ul class="emails">
          {#each group.emails as email}
            <li
              data-read={email.read}
              class:selected={selection.has(email._id)}
              class:email-transitioning={$activeEmailTransitionId === email._id}
            >
              {#if selection.active}
                <label class="checkbox">
                  <input
                    type="checkbox"
                    checked={selection.has(email._id)}
                    onchange={() => selection.toggle(email._id)}
                  />
                </label>
              {/if}
              <div class="email-content">
                {#if email.senderId}
                  <a href="/sources/{email.senderId}" class="sender">
                    <span>{email.fromName || email.fromEmail}</span>
                  </a>
                {:else}
                  <span class="sender">
                    <span>{email.fromName || email.fromEmail}</span>
                  </span>
                {/if}
                <a href="/inbox/{email._id}{returnQuery}" class="email-item">
                  {email.subject}
                </a>
                {#if email.scheduledFor && !email.delivered}
                  <span class="scheduled"
                    ><HeroIcon name="clock" size={14} strokeWidth={2.5} />
                    {new Date(email.scheduledFor).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: $auth.user?.timezone || undefined,
                    })}</span
                  >
                {/if}
                {#if email.tags && email.tags.length > 0}
                  <div class="tags">
                    {#each email.tags as tag (tag._id)}
                      <a href={tagFilterHref("/inbox", [tag.name])} class="tag"
                        ><TagHash /><span>{tagLabel(tag.name)}</span></a
                      >
                    {/each}
                  </div>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  {/if}

  <LoadMoreButton
    hasMore={list.hasMore}
    loading={list.loadingMore}
    onclick={list.loadMore}
  />
</div>

<style>
  .mail-list {
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.85rem;
    margin-bottom: 1.75rem;
    border-bottom: 4px double var(--ink);
    padding-bottom: 1rem;
  }

  .header-controls {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 0.6rem;
    margin-left: auto;
  }

  .filter-tabs {
    display: inline-flex;
    gap: 0.2rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--surface-subtle);
    padding: 0.2rem;
  }

  .filter-tab {
    transition:
      background-color 150ms ease,
      color 150ms ease;
    cursor: pointer;
    border: none;
    border-radius: var(--br-sm);
    background: transparent;
    padding: 0.32rem 0.75rem;
    color: var(--ink-muted);
    font-weight: 600;
    font-size: 0.84rem;

    &.active {
      background: var(--accent-fill);
      color: var(--on-accent);
    }

    &:not(.active):hover {
      color: var(--ink);
    }
  }

  h1 {
    margin: 0;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
  }

  .mail-list :global(.active-tags) {
    gap: 0.25rem 0.65rem;
    margin: -0.75rem 0 1.5rem;
  }

  .bulk-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .checkbox {
    display: flex;
    flex-shrink: 0;
    align-items: flex-start;
    cursor: pointer;
    padding-top: 0.2rem;
  }

  .checkbox input {
    cursor: pointer;
    width: 1rem;
    height: 1rem;
    accent-color: var(--accent-fill);
  }

  .date-group {
    margin-bottom: 1.75rem;

    @media screen and (width > 768px) {
      display: flex;
      align-items: flex-start;
      gap: 0 2.25rem;
    }

    &:not(:last-child) {
      margin-bottom: 2.5rem;
      border-bottom: 1px solid var(--border-hairline);
      padding-bottom: 2.5rem;
    }
  }

  .date-label {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    gap: 0.45rem;
    margin: 0 0 1.15rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface-subtle);
    padding: 0.35rem 0.75rem;
    letter-spacing: 0.02em;
    text-align: center;

    @media screen and (width > 768px) {
      display: flex;
      position: sticky;
      top: 5.5rem;
      flex-shrink: 0;
      flex-direction: column;
      gap: 0.1rem;
      margin-bottom: 0;
      padding: 0;
      width: 4.5rem;
      height: 4.5rem;
    }
  }

  .month {
    color: var(--accent);
    font-weight: 700;
    font-size: 0.74rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .day {
    color: var(--ink);
    font-weight: 700;
    font-size: 1rem;
    line-height: 1;

    @media screen and (width > 768px) {
      font-size: 1.4rem;
    }
  }

  .emails {
    flex: 1;
    margin: 0;
    padding: 0;
    min-width: 0;
    list-style: none;
  }

  .emails li.email-transitioning {
    view-transition-name: email-sheet;
  }

  .emails li:not(:last-child) {
    margin-bottom: 1.35rem;
  }

  .emails li {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
  }

  .emails li.selected {
    margin-left: -0.6rem;
    border-radius: var(--br-md);
    background: oklch(from var(--accent) l c h / 0.06);
    padding: 0.5rem 0.6rem;
  }

  .email-content {
    min-width: 0;
  }

  .email-item {
    display: block;
    transition: color 150ms ease;
    color: var(--ink);
    font-weight: 600;
    font-size: 1.05rem;
    line-height: 1.35;
    letter-spacing: -0.01em;
    text-decoration: none;

    &:hover {
      color: var(--accent);
    }
  }

  .sender {
    display: inline-block;
    position: relative;
    margin-bottom: 0.2rem;
    color: var(--accent);
    font-weight: 600;
    font-size: 0.84rem;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .emails > li[data-read="false"] .sender::after {
    display: block;
    position: absolute;
    top: 0.3rem;
    right: -0.85rem;
    border-radius: var(--br-circle);
    background: var(--accent);
    width: 0.42rem;
    height: 0.42rem;
    content: "";
  }

  .scheduled {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    margin-top: 0.35rem;
    color: var(--ink-subtle);
    font-size: 0.82rem;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.35rem;
  }
</style>
