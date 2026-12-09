<script lang="ts">
  import { tick } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { auth } from "$lib/stores/auth";
  import { documentApi, type SavedDocument } from "$lib/api";
  import { tooltip } from "$lib/tooltip";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";
  import LinkDetailLayout from "$lib/components/LinkDetailLayout.svelte";
  import LinkActionLabel from "$lib/components/LinkActionLabel.svelte";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import FavoriteButton from "$lib/components/FavoriteButton.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import DeleteNotesButton from "$lib/components/DeleteNotesButton.svelte";
  import NoteMarkdown from "$lib/components/NoteMarkdown.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import SEO from "$lib/components/SEO.svelte";

  let { data } = $props();

  let docOverride = $state<SavedDocument | null>(null);
  let error = $state("");
  let deleting = $state(false);

  // Favorite state
  let savingFavorite = $state(false);

  // Tag editor state (mirrors links/[uid]/+page.svelte)
  let editingTagsFor = $state<string | null>(null);
  let tagDraft = $state("");
  let tagError = $state("");
  let savingTags = $state(false);
  let tagInput = $state<HTMLTextAreaElement>();
  let tagButton = $state<HTMLButtonElement>();

  // Schedule for digest popover state (mirrors inbox/[uid] + links/[uid] popovers)
  let showScheduleFor = $state<string | null>(null);
  let scheduleDate = $state("");
  let scheduleTime = $state("08:00");
  let scheduleError = $state("");
  let savingSchedule = $state(false);
  let scheduleInput = $state<HTMLInputElement>();
  let scheduleButton = $state<HTMLButtonElement>();

  $effect(() => {
    void data.doc?._id;
    docOverride = null;
    error = "";
    deleting = false;
    editingTagsFor = null;
    showScheduleFor = null;
  });

  const doc = $derived<SavedDocument | null>(
    docOverride && docOverride._id === data.doc?._id ? docOverride : data.doc,
  );
  const uid = $derived(page.params.uid ?? "");
  const activeToken = $derived($auth.token || (data.token as string | undefined) || null);
  const isScheduledPending = $derived(Boolean(doc?.scheduledFor && !doc?.deliveredInDigestAt));

  function formatDate(ts: number) {
    return new Date(ts).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }

  function formatDateTime(ts: number) {
    return new Date(ts).toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: ($auth.user?.timezone || data.user?.timezone) || undefined,
    });
  }

  function toLocalDateInput(ms: number) {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    };
  }

  function closeTagEditor() {
    editingTagsFor = null;
    tagButton?.focus();
  }

  async function toggleTagEditor(current: SavedDocument) {
    if (editingTagsFor === current._id) {
      closeTagEditor();
      return;
    }
    showScheduleFor = null;
    tagDraft = (current.tags ?? []).map((tag) => tag.name).join("\n");
    tagError = "";
    editingTagsFor = current._id;
    await tick();
    tagInput?.focus();
  }

  async function saveTags(event: SubmitEvent) {
    event.preventDefault();
    const id = editingTagsFor;
    const token = activeToken;
    if (!id || id !== doc?._id || savingTags || !token) return;

    const tags = [...new Set(tagDraft.split("\n").map((name) => name.trim()).filter(Boolean))];
    if (tags.length > 50 || tags.some((name) => name.length > 100)) {
      tagError = "Use up to 50 tags with at most 100 characters each.";
      return;
    }
    savingTags = true;
    tagError = "";
    try {
      const updated = await documentApi.update(id, { tags }, token);
      if (doc?._id === id) docOverride = updated;
      editingTagsFor = null;
      savingTags = false;
      await tick();
      tagButton?.focus();
    } catch (err) {
      tagError = err instanceof Error ? err.message : "Failed to save tags";
    } finally {
      savingTags = false;
    }
  }

  function closeScheduleEditor() {
    showScheduleFor = null;
    scheduleButton?.focus();
  }

  async function toggleScheduleEditor(current: SavedDocument) {
    if (showScheduleFor === current._id) {
      closeScheduleEditor();
      return;
    }
    editingTagsFor = null;
    const initialMs =
      current.scheduledFor && !current.deliveredInDigestAt
        ? current.scheduledFor
        : Date.now() + 24 * 60 * 60 * 1000;
    const parts = toLocalDateInput(initialMs);
    scheduleDate = parts.date;
    scheduleTime = parts.time;
    scheduleError = "";
    showScheduleFor = current._id;
    await tick();
    scheduleInput?.focus();
  }

  async function applySchedule(current: SavedDocument, scheduledFor: "next" | number | null) {
    const token = activeToken;
    if (!token || savingSchedule) return;
    savingSchedule = true;
    scheduleError = "";
    try {
      const updated = await documentApi.update(current._id, { scheduledFor }, token);
      if (doc?._id === current._id) docOverride = updated;
      showScheduleFor = null;
      savingSchedule = false;
      await tick();
      scheduleButton?.focus();
    } catch (err) {
      scheduleError = err instanceof Error ? err.message : "Failed to update digest schedule";
    } finally {
      savingSchedule = false;
    }
  }

  async function handleScheduleSubmit(event: SubmitEvent, current: SavedDocument) {
    event.preventDefault();
    if (!scheduleDate) return;
    const ms = new Date(`${scheduleDate}T${scheduleTime || "08:00"}`).getTime();
    if (Number.isNaN(ms)) {
      scheduleError = "Please pick a valid date and time.";
      return;
    }
    await applySchedule(current, ms);
  }

  async function toggleFavorite(current: SavedDocument) {
    const token = activeToken;
    if (savingFavorite || !token) return;
    savingFavorite = true;
    error = "";
    try {
      const favorite = !current.favorite;
      const updated = await documentApi.update(current._id, { favorite }, token);
      if (doc?._id === current._id) docOverride = updated;
    } catch {
      error = "Couldn’t update your favorite. Please try again.";
    } finally {
      savingFavorite = false;
    }
  }

  async function handleDelete() {
    const token = activeToken;
    if (deleting || !doc) return;
    if (!token) {
      error = "Sign in to delete this note.";
      return;
    }
    error = "";
    deleting = true;
    try {
      await documentApi.delete(doc._id, token);
      await goto("/documents", { invalidateAll: true });
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to delete note";
      deleting = false;
    }
  }
</script>

<SEO
  path={`/documents/${uid}`}
  data={{
    meta_title: doc?.title || "Note",
    meta_description: "View your saved note",
  }}
/>

<div class="note-detail">
  <div class="back-nav">
    <a href="/documents"><HeroIcon name="arrow-left" /> Back to Notes</a>
  </div>

  {#if !doc}
    <p class="error">{data.error || "Note not found"}</p>
  {:else}
    {@const current = doc}
    <LinkDetailLayout>
      {#snippet actions()}
        <FavoriteButton
          favorite={current.favorite}
          title={current.title}
          disabled={savingFavorite || savingTags || savingSchedule}
          onclick={() => toggleFavorite(current)}
        />

        <div class="popover-action">
          <button
            type="button"
            class="btn btn-white"
            class:is-scheduled={isScheduledPending}
            bind:this={scheduleButton}
            use:tooltip={isScheduledPending ? "Digest schedule" : "Schedule for digest"}
            aria-expanded={showScheduleFor === current._id}
            disabled={savingSchedule || savingFavorite || savingTags}
            onclick={() => toggleScheduleEditor(current)}
          >
            <LinkActionLabel
              icon="alarm-clock"
              label={isScheduledPending ? "Digest schedule" : "Schedule for digest"}
            />
          </button>
          {#if showScheduleFor === current._id}
            <form class="action-popover" onsubmit={(e) => handleScheduleSubmit(e, current)}>
              <p class="popover-title">Include in digest</p>
              <label>
                <span>Date</span>
                <input type="date" bind:this={scheduleInput} bind:value={scheduleDate} required disabled={savingSchedule} />
              </label>
              <label>
                <span>Time</span>
                <input type="time" bind:value={scheduleTime} required disabled={savingSchedule} />
              </label>
              <div class="actions">
                <button type="submit" class="btn btn-black btn-sm" disabled={savingSchedule}>
                  {savingSchedule ? "Saving…" : "Schedule"}
                </button>
                <button
                  type="button"
                  class="btn btn-white btn-sm"
                  disabled={savingSchedule}
                  onclick={() => applySchedule(current, "next")}
                >
                  Next digest
                </button>
                {#if isScheduledPending}
                  <button
                    type="button"
                    class="btn btn-white btn-sm"
                    disabled={savingSchedule}
                    onclick={() => applySchedule(current, null)}
                  >
                    Clear
                  </button>
                {/if}
                <button type="button" class="btn btn-white btn-sm" disabled={savingSchedule} onclick={closeScheduleEditor}>
                  Cancel
                </button>
              </div>
              {#if scheduleError}<p class="error" role="alert">{scheduleError}</p>{/if}
            </form>
          {/if}
        </div>

        <div class="popover-action">
          <button
            type="button"
            class="btn btn-white"
            bind:this={tagButton}
            use:tooltip={current.tags?.length ? "Edit tags" : "Add tags"}
            aria-expanded={editingTagsFor === current._id}
            disabled={savingTags || savingFavorite || savingSchedule}
            onclick={() => toggleTagEditor(current)}
          >
            <LinkActionLabel icon="tag" label={current.tags?.length ? "Edit tags" : "Add tags"} />
          </button>
          {#if editingTagsFor === current._id}
            <form class="action-popover" onsubmit={saveTags}>
              <label for="note-tags">Tags (one per line)</label>
              <textarea id="note-tags" rows="3" bind:this={tagInput} bind:value={tagDraft} disabled={savingTags}></textarea>
              <div class="actions">
                <button type="submit" class="btn btn-white btn-sm" disabled={savingTags || savingFavorite || savingSchedule}>
                  {savingTags ? "Saving…" : "Save tags"}
                </button>
                <button type="button" class="btn btn-white btn-sm" disabled={savingTags} onclick={closeTagEditor}>Cancel</button>
              </div>
              {#if tagError}<p class="error" role="alert">{tagError}</p>{/if}
            </form>
          {/if}
        </div>

        {#if activeToken}
          <ShareButton
            path={async () => {
              const { key } = await documentApi.createPrivateShare(current._id, activeToken);
              return `/shared/notes/${encodeURIComponent(current._id)}/${encodeURIComponent(key)}`;
            }}
            title={current.title}
            label="Share note"
          />
        {/if}

        <DeleteNotesButton {deleting} onconfirm={handleDelete} />
      {/snippet}

      <header>
        <h1>{current.title}</h1>
        <div class="meta">
          <span class="source-pill">{current.source.toUpperCase()}</span>
          <span class="date">{formatDate(current._creationTime)}</span>
          {#if isScheduledPending && current.scheduledFor}
            <span class="schedule-pill">
              <HeroIcon name="alarm-clock" size="0.9em" />
              Scheduled for digest · {formatDateTime(current.scheduledFor)}
            </span>
          {:else if current.deliveredInDigestAt}
            <span class="delivered-pill">
              Included in digest · {formatDate(current.deliveredInDigestAt)}
            </span>
          {/if}
        </div>
      </header>

      {#if current.tags && current.tags.length > 0}
        <div class="tags">
          {#each current.tags as tag (tag._id)}
            <a href={tagFilterHref("/documents", [tag.name])} class="tag">
              <TagHash /><span>{tagLabel(tag.name)}</span>
            </a>
          {/each}
        </div>
      {/if}

      <NoteMarkdown body={current.body} title={current.title} />

      <p class="visibility">
        Private note. Only visible to you unless you share a private link.
      </p>

      {#if error}
        <p class="error" role="alert">{error}</p>
      {/if}
    </LinkDetailLayout>
  {/if}
</div>

<style>
  .note-detail {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  header {
    margin-bottom: 1.25rem;
  }

  h1 {
    margin: 0 0 0.65rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    line-height: 1.18;
    letter-spacing: -0.025em;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem 0.9rem;
    font-size: var(--fs-sm);
  }

  .source-pill,
  .schedule-pill,
  .delivered-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background: var(--surface-subtle);
    padding: 0.08rem 0.6rem;
    font-weight: 600;
    font-size: var(--fs-xs);
    color: var(--ink-subtle);
  }

  .schedule-pill {
    border-color: var(--accent);
    color: var(--accent);
  }

  .date {
    color: var(--ink-subtle);
  }

  .tags {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1.25rem;
  }

  .action-popover {
    display: grid;
    gap: 0.55rem;
    position: absolute;
    z-index: 2;
    bottom: calc(100% + 0.5rem);
    left: 0;
    width: min(19rem, 90vw);
    padding: 1rem;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: var(--br-md);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
  }

  .popover-title {
    margin: 0;
    font-weight: 600;
    font-size: var(--fs-sm);
    color: var(--ink);
  }

  .action-popover label {
    display: grid;
    gap: 0.25rem;
    font-size: var(--fs-xs);
    color: var(--ink-subtle);
  }

  .action-popover textarea,
  .action-popover input {
    width: 100%;
    box-sizing: border-box;
  }

  .action-popover textarea {
    resize: vertical;
  }

  .is-scheduled {
    border-color: var(--accent);
    color: var(--accent);
  }

  @media (min-width: 900px) {
    .popover-action {
      position: relative;
    }

    .popover-action > button {
      width: 2.5rem;
      height: 2.5rem;
      padding: 0;
      font-size: 1.125rem;
    }

    .action-popover {
      inset: 0 calc(100% + 0.5rem) auto auto;
      width: 19rem;
      max-height: 60dvh;
      overflow-y: auto;
    }
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .visibility {
    margin-top: 1.15rem;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
  }

  .error {
    margin-top: 1rem;
    color: #dc2626;
  }
</style>
