<script lang="ts">
  import DeleteNotesButton from "$lib/components/DeleteNotesButton.svelte";
  import LoadMoreButton from "$lib/components/LoadMoreButton.svelte";
  import NoteList from "$lib/components/NoteList.svelte";
  import TagFilter from "$lib/components/TagFilter.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { documentApi, type SavedDocumentListItem } from "$lib/api";
  import { auth } from "$lib/stores/auth";
  import { invalidateAll } from "$app/navigation";
  import { PAGE_SIZE } from "$lib/constants";
  import { createPaginatedList } from "$lib/pagination.svelte";
  import { createSelection } from "$lib/selection.svelte";
  import { applyTagFilter, tagFilterHref } from "$lib/tagFilter";

  let { data } = $props();

  const selection = createSelection();
  let deleting = $state(false);
  let deleteError = $state("");

  const pendingFavorites = new SvelteSet<string>();
  let favoriteError = $state("");
  let favoriteOverrides = $state<Record<string, boolean>>({});

  const pendingSchedule = new SvelteSet<string>();
  let scheduleError = $state("");
  let scheduleOverrides = $state<
    Record<string, { scheduledFor?: number; deliveredInDigestAt?: number }>
  >({});

  const list = createPaginatedList<SavedDocumentListItem>({
    initialItems: () => data.docs,
    initialCursor: () => data.cursor,
    initialHasMore: () => data.hasMore,
    resetDeps: () => data.selectedTags,
    onReset: () => {
      favoriteOverrides = {};
      scheduleOverrides = {};
      selection.clear();
    },
    canLoadMore: () => Boolean($auth.token || data.token),
    fetchPage: (cursor) =>
      documentApi.listPaginated(
        ($auth.token || data.token)!,
        PAGE_SIZE,
        cursor,
        [...data.selectedTags],
      ),
  });

  let notes = $derived.by<SavedDocumentListItem[]>(() =>
    list.items.map((note) => {
      let next = note;
      if (favoriteOverrides[note._id] !== undefined) {
        next = { ...next, favorite: favoriteOverrides[note._id] };
      }
      if (scheduleOverrides[note._id] !== undefined) {
        next = { ...next, ...scheduleOverrides[note._id] };
      }
      return next;
    }),
  );

  let filtering = $derived(data.selectedTags.length > 0);

  async function bulkDelete() {
    const token = $auth.token || data.token;
    if (deleting || !selection.hasAny) return;
    if (!token) {
      deleteError = "Sign in to delete notes.";
      return;
    }
    deleteError = "";
    deleting = true;
    try {
      const ids = selection.ids();
      for (let start = 0; start < ids.length; start += 200) {
        await documentApi.bulkDelete(ids.slice(start, start + 200), token);
      }
      selection.clear();
      await invalidateAll();
    } catch (err) {
      deleteError = err instanceof Error ? err.message : "Failed to delete notes";
    } finally {
      deleting = false;
    }
  }

  async function setFavorite(id: string, favorite: boolean) {
    const token = $auth.token || data.token;
    if (pendingFavorites.has(id) || !token) return;
    favoriteError = "";
    pendingFavorites.add(id);
    try {
      await documentApi.update(id, { favorite }, token);
      favoriteOverrides[id] = favorite;
    } catch {
      favoriteError = "Couldn’t update your favorite. Please try again.";
    } finally {
      pendingFavorites.delete(id);
    }
  }

  async function toggleSchedule(note: SavedDocumentListItem) {
    const token = $auth.token || data.token;
    if (pendingSchedule.has(note._id) || !token) return;
    scheduleError = "";
    pendingSchedule.add(note._id);
    const isCurrentlyScheduled = Boolean(note.scheduledFor && !note.deliveredInDigestAt);
    const nextScheduledFor = isCurrentlyScheduled ? null : "next";
    try {
      const updated = await documentApi.update(note._id, { scheduledFor: nextScheduledFor }, token);
      scheduleOverrides[note._id] = {
        scheduledFor: updated.scheduledFor,
        deliveredInDigestAt: updated.deliveredInDigestAt,
      };
    } catch (err) {
      scheduleError =
        err instanceof Error
          ? err.message
          : "Couldn’t update digest schedule. Please try again.";
    } finally {
      pendingSchedule.delete(note._id);
    }
  }

  async function bulkSchedule(scheduledFor: "next" | number | null) {
    const token = $auth.token || data.token;
    if (!token || !selection.hasAny || pendingSchedule.size) return;
    scheduleError = "";
    const ids = selection.ids();
    for (const id of ids) pendingSchedule.add(id);
    try {
      for (let start = 0; start < ids.length; start += 200) {
        const batch = ids.slice(start, start + 200);
        const res = await documentApi.schedule(batch, scheduledFor, token);
        for (const id of batch) {
          scheduleOverrides[id] =
            res.scheduledFor === null
              ? { scheduledFor: undefined, deliveredInDigestAt: undefined }
              : { scheduledFor: res.scheduledFor, deliveredInDigestAt: undefined };
        }
        selection.remove(batch);
      }
      await invalidateAll();
    } catch (err) {
      scheduleError =
        err instanceof Error
          ? err.message
          : "Couldn’t update digest schedule for the selected notes.";
    } finally {
      for (const id of ids) pendingSchedule.delete(id);
    }
  }
</script>

<SEO
  path="/documents"
  data={{
    meta_title: "Notes",
    meta_description: "View your saved Markdown notes",
  }}
/>

<div class="notes-list">
  <header>
    <h1>Notes</h1>
    {#if notes.length > 0}
      <div class="bulk-actions">
        {#if selection.active}
          <button
            type="button"
            class="btn btn-white btn-sm"
            onclick={() => selection.toggleAll(notes.map((n) => n._id))}
          >
            {selection.size === notes.length ? "Deselect All" : "Select All"}
          </button>
          {#if selection.hasAny}
            <button
              type="button"
              class="btn btn-white btn-sm"
              onclick={() => bulkSchedule("next")}
              disabled={pendingSchedule.size > 0}
              title="Include selected notes in your next digest"
            >
              Add to digest
            </button>
            <button
              type="button"
              class="btn btn-white btn-sm"
              onclick={() => bulkSchedule(null)}
              disabled={pendingSchedule.size > 0}
              title="Clear digest schedule for selected notes"
            >
              Unschedule
            </button>
            <DeleteNotesButton bulk count={selection.size} {deleting} onconfirm={bulkDelete} />
          {/if}
          <button type="button" class="btn btn-white btn-sm" onclick={selection.exit}>Cancel</button>
        {:else}
          <button type="button" class="btn btn-white btn-sm" onclick={selection.enter}>Select</button>
        {/if}
      </div>
    {/if}
  </header>

  {#if data.error}
    <p role="alert">{data.error}</p>
  {/if}
  {#if deleteError}
    <p role="alert">{deleteError}</p>
  {/if}

  {#if data.tags.length > 0 || filtering}
    <div class="toolbar">
      <TagFilter
        tags={data.tags}
        selected={data.selectedTags}
        onchange={(names) => applyTagFilter("/documents", names)}
      />
    </div>
  {/if}

  {#if notes.length === 0 && !data.error}
    <div class="empty-state">
      {#if filtering}
        <p>No notes with {data.selectedTags.length > 1 ? "these tags" : "this tag"}</p>
        <p class="hint"><a href="/documents">Show all notes</a></p>
      {:else}
        <p>No saved notes yet</p>
        <p class="hint">
          Connect an MCP client in your <a href={`/user/${data.user?.username ?? ""}#mcp`}>account settings</a> to save Markdown notes here
        </p>
      {/if}
    </div>
  {:else if notes.length > 0}
    {#if favoriteError}<p role="alert">{favoriteError}</p>{/if}
    {#if scheduleError}<p role="alert">{scheduleError}</p>{/if}
    <NoteList
      {notes}
      tagHref={(tag) => tagFilterHref("/documents", [tag.name])}
      detailsHref={(note) => `/documents/${encodeURIComponent(note._id)}`}
      selectMode={selection.active}
      selected={selection.selected}
      onToggleSelect={selection.toggle}
      onFavorite={setFavorite}
      {pendingFavorites}
      onToggleSchedule={toggleSchedule}
      {pendingSchedule}
    />

    <LoadMoreButton
      hasMore={list.hasMore}
      loading={list.loadingMore}
      onclick={list.loadMore}
    />
  {/if}
</div>

<style>
  .notes-list {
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

  .bulk-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 2rem;
  }

  .empty-state {
    padding: 3rem 1rem;
    text-align: center;
    color: var(--ink-muted);
  }

  .empty-state p {
    margin: 0 0 0.5rem;
  }

  .hint {
    font-size: var(--fs-sm);
    color: var(--ink-subtle);
  }

  .hint a {
    color: var(--ink);
    font-weight: 500;
  }
</style>
