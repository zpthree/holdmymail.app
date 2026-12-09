<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import FavoriteButton from "$lib/components/FavoriteButton.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { tooltip } from "$lib/tooltip";
  import type { LinkTag, SavedDocumentListItem } from "$lib/api";
  import { tagLabel } from "$lib/tagFilter";

  let {
    notes,
    tagHref,
    detailsHref,
    selectMode = false,
    selected = new Set<string>(),
    onToggleSelect,
    onFavorite,
    pendingFavorites,
    onToggleSchedule,
    pendingSchedule,
  }: {
    notes: SavedDocumentListItem[];
    tagHref: (tag: LinkTag) => string;
    detailsHref: (note: SavedDocumentListItem) => string;
    selectMode?: boolean;
    selected?: Set<string>;
    onToggleSelect?: (id: string) => void;
    onFavorite?: (id: string, favorite: boolean) => void;
    pendingFavorites?: ReadonlySet<string>;
    onToggleSchedule?: (note: SavedDocumentListItem) => void;
    pendingSchedule?: ReadonlySet<string>;
  } = $props();

  function formatCardDate(ts: number): string {
    const date = new Date(ts);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(sameYear ? {} : { year: "numeric" }),
    });
  }

  function isScheduledPending(note: SavedDocumentListItem): boolean {
    return Boolean(note.scheduledFor && !note.deliveredInDigestAt);
  }
</script>

<ul class="notes-grid">
  {#each notes as note (note._id)}
    {@const detailUrl = detailsHref(note)}
    {@const scheduled = isScheduledPending(note)}
    <li class="note-card" class:selected={selected.has(note._id)}>
      {#if selectMode}
        <label class="card-checkbox">
          <input
            type="checkbox"
            checked={selected.has(note._id)}
            aria-label={`Select ${note.title}`}
            onchange={() => onToggleSelect?.(note._id)}
          />
        </label>
      {/if}

      <div class="card-body" class:has-checkbox={selectMode}>
        <div class="card-meta">
          <span class="card-source">
            <span class="source-tag">{note.source.toUpperCase()}</span>
          </span>
          <time class="card-date" datetime={new Date(note._creationTime).toISOString()}>
            {formatCardDate(note._creationTime)}
          </time>
        </div>

        <a href={detailUrl} class="card-title" title={note.title}>{note.title}</a>

        {#if note.snippet}
          <p class="card-desc">{note.snippet}</p>
        {/if}

        {#if note.tags && note.tags.length > 0}
          <div class="tags card-tags">
            {#each note.tags as tag (tag._id)}
              <a href={tagHref(tag)} class="tag">
                <TagHash /><span>{tagLabel(tag.name)}</span>
              </a>
            {/each}
          </div>
        {/if}
      </div>

      <div class="card-footer">
        <div class="card-footer-links">
          <a class="card-read" href={detailUrl}>
            Read note
          </a>
          {#if scheduled && note.scheduledFor}
            <span class="schedule-badge" title={`Scheduled for digest (${new Date(note.scheduledFor).toLocaleString()})`}>
              <HeroIcon name="alarm-clock" size="0.85em" />
              {formatCardDate(note.scheduledFor)}
            </span>
          {:else if note.deliveredInDigestAt}
            <span class="delivered-badge" title={`Included in digest on ${new Date(note.deliveredInDigestAt).toLocaleDateString()}`}>
              In digest
            </span>
          {/if}
        </div>

        {#if !selectMode && (onToggleSchedule || onFavorite)}
          <div class="card-footer-actions" role="group" aria-label="Note actions">
            {#if onToggleSchedule}
              <button
                type="button"
                class="icon-btn"
                class:is-scheduled={scheduled}
                aria-label={scheduled
                  ? `Remove ${note.title} from digest schedule`
                  : `Schedule ${note.title} for next digest`}
                aria-pressed={scheduled}
                use:tooltip={scheduled ? "Remove from digest schedule" : "Include in next digest"}
                disabled={pendingSchedule?.has(note._id)}
                onclick={() => onToggleSchedule?.(note)}
              >
                <HeroIcon name="alarm-clock" />
              </button>
            {/if}
            {#if onFavorite}
              <FavoriteButton
                favorite={note.favorite}
                title={note.title}
                disabled={pendingFavorites?.has(note._id)}
                onclick={() => onFavorite?.(note._id, !note.favorite)}
              />
            {/if}
          </div>
        {/if}
      </div>
    </li>
  {/each}
</ul>

<style>
  .notes-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.25rem;
    margin: 0;
    padding: 0;
    width: 100%;
    list-style: none;

    @media (min-width: 640px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (min-width: 960px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.4rem;
    }
  }

  .note-card {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    color: var(--ink);
    transition:
      border-color 150ms ease,
      background-color 150ms ease;

    &:hover {
      border-color: var(--border-strong);
    }

    &.selected {
      border-color: var(--accent-fill);
      background: var(--accent-tint);
      box-shadow: 0 0 0 1px var(--accent-fill);
    }
  }

  .card-checkbox {
    position: absolute;
    top: 0.75rem;
    left: 0.75rem;
    z-index: 2;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    width: 1.75rem;
    height: 1.75rem;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
    cursor: pointer;

    input {
      margin: 0;
      width: 1rem;
      height: 1rem;
      cursor: pointer;
      accent-color: var(--accent-fill);
    }
  }

  .card-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.5rem;
    padding: 1rem 1.05rem;
    min-width: 0;

    &.has-checkbox .card-meta {
      padding-left: 2.15rem;
    }
  }

  .card-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
    color: var(--ink-subtle);
    font-size: var(--fs-xs);
  }

  .source-tag {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background: var(--surface-subtle);
    padding: 0.05rem 0.5rem;
    font-weight: 600;
    font-size: 0.7rem;
    color: var(--ink-subtle);
  }

  .card-date {
    flex-shrink: 0;
    color: var(--ink-subtle);
    white-space: nowrap;
  }

  .card-title {
    display: -webkit-box;
    line-clamp: 2;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: var(--ink);
    font-weight: 600;
    font-size: 1.08rem;
    line-height: 1.3;
    letter-spacing: -0.01em;
    text-decoration: none;
    text-overflow: ellipsis;
    overflow-wrap: anywhere;

    &:hover,
    &:focus-visible {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .card-desc {
    display: -webkit-box;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.9rem;
    line-height: 1.5;
  }

  .card-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin-top: 0.25rem;
  }

  .card-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-top: auto;
    border-top: 1px solid var(--border-hairline);
    padding: 0.55rem 1.05rem;
    color: var(--ink-subtle);
    font-size: 0.84rem;
  }

  .card-footer-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  .card-read {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    color: var(--ink-muted);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--ink);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .schedule-badge,
  .delivered-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background: var(--surface-subtle);
    padding: 0.05rem 0.5rem;
    color: var(--ink-subtle);
    font-weight: 600;
    font-size: 0.72rem;
  }

  .schedule-badge {
    border-color: var(--accent);
    color: var(--accent);
  }

  .card-footer-actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.4rem;
  }

  .icon-btn {
    display: inline-grid;
    place-items: center;
    width: 1.9rem;
    height: 1.9rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: transparent;
    color: var(--ink-subtle);
    cursor: pointer;
    padding: 0;
    font-size: 0.95rem;
    transition: border-color 150ms ease, color 150ms ease, background-color 150ms ease;

    &:hover:not(:disabled) {
      border-color: var(--border-strong);
      color: var(--ink);
    }

    &.is-scheduled {
      border-color: var(--accent);
      color: var(--accent);
      background: var(--accent-tint);
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
</style>
