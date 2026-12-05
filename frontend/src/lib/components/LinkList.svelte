<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import { tooltip } from "$lib/tooltip";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import LinkActionLabel from "$lib/components/LinkActionLabel.svelte";
  import FavoriteButton from "$lib/components/FavoriteButton.svelte";
  import LinkVisibilityButton from "$lib/components/LinkVisibilityButton.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import type { LinkTag, PublicLink } from "$lib/api";
  import { tagLabel } from "$lib/tagFilter";
  import { safeHttpUrl } from "$lib/safeUrl";

  type ListLink = PublicLink & { hidden?: boolean; favorite?: boolean };

  let {
    links,
    tagHref,
    detailsHref,
    layout = "list",
    inlineActions = false,
    selectMode = false,
    selected = new Set<string>(),
    onToggleSelect,
    onSetHidden,
    pendingVisibility,
    onFavorite,
    pendingFavorites,
  }: {
    links: ListLink[];
    tagHref: (tag: LinkTag) => string;
    /** When set, shows a link to the detail page */
    detailsHref?: (link: ListLink) => string;
    layout?: "list" | "grid";
    inlineActions?: boolean;
    selectMode?: boolean;
    selected?: Set<string>;
    onSetHidden?: (id: string, hidden: boolean) => void;
    onFavorite?: (id: string, favorite: boolean) => void;
    pendingFavorites?: ReadonlySet<string>;
    pendingVisibility?: ReadonlySet<string>;
    onToggleSelect?: (id: string) => void;
  } = $props();

  type DateGroup = { month: string; day: string; links: ListLink[] };

  let grouped = $derived<DateGroup[]>(
    layout === "list" ? groupByDate(links) : [],
  );

  const failedImages = new SvelteSet<string>();

  function linkDate(link: ListLink): number {
    return link.publishedAt ?? link._creationTime;
  }

  function formatCardDate(ts: number): string {
    const date = new Date(ts);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(sameYear ? {} : { year: "numeric" }),
    });
  }

  function groupByDate(links: ListLink[]): DateGroup[] {
    const groups = new Map<string, ListLink[]>();

    for (const link of links) {
      const date = new Date(linkDate(link));
      const key = date.toLocaleDateString("en-US", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });

      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(link);
    }

    return Array.from(groups.entries()).map(([key, links]) => {
      const date = new Date(linkDate(links[0]));
      const month = date
        .toLocaleDateString("en-US", { month: "short" })
        .toUpperCase();
      const day = String(date.getDate());

      return { month, day, links };
    });
  }

  function hostname(url: string) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url;
    }
  }
</script>

{#if layout === "grid"}
  <ul class="links-grid">
    {#each links as link (link._id)}
      {@const safeUrl = safeHttpUrl(link.url)}
      {@const detailUrl = detailsHref?.(link)}
      {@const primaryHref = detailUrl ?? safeUrl}
      {@const primaryExternal = !detailUrl && Boolean(safeUrl)}
      {@const safeOgImage = safeHttpUrl(link.ogImage)}
      {@const safeFavicon = safeHttpUrl(link.favicon)}
      {@const titleText = link.title || link.ogTitle || link.url}
      {@const hostText = link.ogSiteName || hostname(link.url)}
      {@const showImage = Boolean(safeOgImage && !failedImages.has(link._id))}
      <li
        class="link-card"
        class:selected={selected.has(link._id)}
        class:is-hidden={link.hidden}
      >
        {#if selectMode}
          <label class="card-checkbox">
            <input
              type="checkbox"
              checked={selected.has(link._id)}
              aria-label={`Select ${titleText}`}
              onchange={() => onToggleSelect?.(link._id)}
            />
          </label>
        {/if}

        <div class="card-media">
          {#if showImage && primaryHref}
            <a
              href={primaryHref}
              target={primaryExternal ? "_blank" : undefined}
              rel={primaryExternal ? "noopener noreferrer" : undefined}
              class="card-thumb"
              tabindex="-1"
            >
              <img
                src={safeOgImage}
                alt=""
                loading="lazy"
                onerror={() => failedImages.add(link._id)}
              />
            </a>
          {:else if showImage}
            <div class="card-thumb">
              <img
                src={safeOgImage}
                alt=""
                loading="lazy"
                onerror={() => failedImages.add(link._id)}
              />
            </div>
          {:else if primaryHref}
            <a
              href={primaryHref}
              target={primaryExternal ? "_blank" : undefined}
              rel={primaryExternal ? "noopener noreferrer" : undefined}
              class="card-placeholder"
              tabindex="-1"
            >
              {#if safeFavicon}
                <img
                  src={safeFavicon}
                  alt=""
                  class="placeholder-favicon"
                  width="28"
                  height="28"
                  onerror={(e) => {
                    const target = e.currentTarget as HTMLImageElement;
                    target.style.display = "none";
                  }}
                />
              {/if}
              <span class="placeholder-host">{hostText}</span>
            </a>
          {:else}
            <div class="card-placeholder">
              <span class="placeholder-host">{hostText}</span>
            </div>
          {/if}
        </div>

        <div class="card-body">
          <div class="card-meta">
            <span class="card-source">
              {#if safeFavicon}
                <img
                  src={safeFavicon}
                  alt=""
                  class="favicon"
                  width="14"
                  height="14"
                  onerror={(e) => {
                    const target = e.currentTarget as HTMLImageElement;
                    target.style.display = "none";
                  }}
                />
              {/if}
              <span class="card-host-text">{hostText}</span>
            </span>
            <time class="card-date" datetime={new Date(linkDate(link)).toISOString()}>
              {formatCardDate(linkDate(link))}
            </time>
          </div>

          {#if primaryHref}
            <a
              href={primaryHref}
              target={primaryExternal ? "_blank" : undefined}
              rel={primaryExternal ? "noopener noreferrer" : undefined}
              class="card-title"
              title={titleText}>{titleText}</a
            >
          {:else}
            <span class="card-title" title={titleText}>{titleText}</span>
          {/if}

          {#if link.ogDescription || link.description}
            <p class="card-desc">{link.ogDescription || link.description}</p>
          {/if}

          {#if link.tags.length > 0}
            <div class="tags card-tags">
              {#each link.tags as tag (tag._id)}
                <a href={tagHref(tag)} class="tag"
                  ><TagHash /><span>{tagLabel(tag.name)}</span></a
                >
              {/each}
            </div>
          {/if}
        </div>

        {#if (detailUrl && safeUrl) || onFavorite || onSetHidden || link.hidden}
          <div class="card-footer">
            <div class="card-footer-links">
              {#if detailUrl && safeUrl}
                <a
                  class="card-visit"
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Visit <HeroIcon name="arrow-top-right-on-square" />
                </a>
              {/if}
              {#if link.hidden}
                <span class="hidden-badge" title="Hidden from your public feed"
                  >Hidden</span
                >
              {/if}
            </div>

            {#if !selectMode && (onSetHidden || onFavorite)}
              <div class="card-footer-actions" role="group" aria-label="Link actions">
                {#if onSetHidden}
                  <LinkVisibilityButton
                    hidden={link.hidden}
                    linkTitle={titleText}
                    disabled={pendingVisibility?.has(link._id)}
                    onclick={() => onSetHidden?.(link._id, !link.hidden)}
                  />
                {/if}
                {#if onFavorite}
                  <FavoriteButton
                    favorite={link.favorite}
                    title={titleText}
                    disabled={pendingFavorites?.has(link._id)}
                    onclick={() => onFavorite?.(link._id, !link.favorite)}
                  />
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{:else}
{#each grouped as group}
  <section class="date-group">
    <h2 class="date-label">
      <span class="month">{group.month}</span>
      <span class="day">{group.day}</span>
    </h2>
    <ul class="links">
      {#each group.links as link (link._id)}
        {@const safeUrl = safeHttpUrl(link.url)}
        {@const safeOgImage = safeHttpUrl(link.ogImage)}
        {@const safeFavicon = safeHttpUrl(link.favicon)}
        <li class="link-item" class:selected={selected.has(link._id)}>
          {#if selectMode}
            <label class="checkbox">
              <input
                type="checkbox"
                checked={selected.has(link._id)}
                onchange={() => onToggleSelect?.(link._id)}
              />
            </label>
          {/if}
          {#if safeOgImage && safeUrl}
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="link-thumb"
              tabindex="-1"
            >
              <img
                src={safeOgImage}
                alt=""
                loading="lazy"
                onerror={(e) => {
                  const target = e.currentTarget as HTMLImageElement;
                  target.style.display = "none";
                }}
              />
            </a>
          {:else}
            <div class="link-nothumb"></div>
          {/if}
          <div class="link-info">
            {#if safeUrl}
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="link-title">{link.title || link.ogTitle || link.url}</a
              >
            {:else}
              <span class="link-title">{link.title || link.ogTitle || link.url}</span>
            {/if}
            <span class="link-host">
              {#if safeFavicon}
                <img
                  src={safeFavicon}
                  alt=""
                  class="favicon"
                  width="14"
                  height="14"
                  onerror={(e) => {
                    const target = e.currentTarget as HTMLImageElement;
                    target.style.display = "none";
                  }}
                />
              {/if}
              {link.ogSiteName || hostname(link.url)}
              {#if onFavorite && !selectMode}
                <FavoriteButton favorite={link.favorite} title={link.title || link.ogTitle || link.url}
                  disabled={pendingFavorites?.has(link._id)}
                  onclick={() => onFavorite?.(link._id, !link.favorite)} />
              {/if}
              {#if inlineActions && detailsHref}
                <span aria-hidden="true">·</span>
                <a class="inline-action" href={detailsHref(link)}>Details</a>
              {/if}
              {#if inlineActions && onSetHidden && !selectMode}
                <span aria-hidden="true">·</span>
                <button type="button" class="inline-action"
                  disabled={pendingVisibility?.has(link._id)}
                  onclick={() => onSetHidden?.(link._id, !link.hidden)}>
                  {link.hidden ? "Show on public feed" : "Hide from public feed"}
                </button>
              {/if}
              {#if link.hidden && (!onSetHidden || selectMode)}
                <span class="hidden-badge" title="Hidden from your public feed"
                  >Hidden</span
                >
              {/if}
            </span>
            {#if link.ogDescription || link.description}
              <span class="link-desc"
                >{link.ogDescription || link.description}</span
              >
            {/if}
            {#if link.tags.length > 0}
              <div class="tags">
                {#each link.tags as tag (tag._id)}
                  <a href={tagHref(tag)} class="tag"
                    ><TagHash /><span>{tagLabel(tag.name)}</span></a
                  >
                {/each}
              </div>
            {/if}
          </div>
          {#if !inlineActions && (detailsHref || (onSetHidden && !selectMode))}
            <div class="link-actions" role="group" aria-label="Link actions">
              {#if detailsHref}
                <a href={detailsHref(link)} class="link-details" use:tooltip={"View link details"} aria-label={`Details for ${link.title || link.ogTitle || link.url}`}>
                  <LinkActionLabel icon="information-circle" label="Details" />
                </a>
              {/if}
              {#if onSetHidden && !selectMode}
                <LinkVisibilityButton
                  hidden={link.hidden}
                  linkTitle={link.title || link.ogTitle || link.url}
                  disabled={pendingVisibility?.has(link._id)}
                  onclick={() => onSetHidden?.(link._id, !link.hidden)}
                />
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/each}
{/if}

<style>
  .links-grid {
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

  .link-card {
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

    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      &:hover .card-thumb img {
        transform: scale(1.03);
      }
    }

    &.selected {
      border-color: var(--accent);
      background: var(--accent-tint);
      box-shadow: 0 0 0 1px var(--accent);
    }

    &.is-hidden .card-media {
      opacity: 0.72;
    }
  }

  .card-checkbox {
    position: absolute;
    top: 0.65rem;
    left: 0.65rem;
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
      accent-color: var(--accent);
    }
  }

  .card-media {
    position: relative;
    border-bottom: 1px solid var(--border-hairline);
    background: var(--surface-subtle);
    aspect-ratio: 16 / 9;
    overflow: hidden;
  }

  .card-thumb {
    display: block;
    width: 100%;
    height: 100%;
    text-decoration: none;

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 220ms ease;
    }
  }

  .card-placeholder {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 0.45rem;
    width: 100%;
    height: 100%;
    padding: 1.25rem;
    color: var(--ink-subtle);
    text-decoration: none;

    &:hover {
      color: var(--ink);
    }
  }

  .placeholder-favicon {
    width: 28px;
    height: 28px;
    border-radius: var(--br-sm);
    opacity: 0.85;
  }

  .placeholder-host {
    max-width: 100%;
    overflow: hidden;
    font-size: var(--fs-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.95rem 1.05rem;
    min-width: 0;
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

  .card-source {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
  }

  .card-host-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    line-clamp: 2;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.9rem;
    line-height: 1.5;
  }

  .card-tags {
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

  .card-visit {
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

  .card-footer-actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.4rem;
  }

  .checkbox {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    cursor: pointer;
  }

  .checkbox input {
    cursor: pointer;
    width: 1rem;
    height: 1rem;
    accent-color: var(--accent);
  }

  .date-group {
    margin-bottom: 1.75rem;

    @media (min-width: 900px) {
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

    @media (min-width: 900px) {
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

    @media (min-width: 900px) {
      font-size: 1.4rem;
    }
  }

  .links {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.35rem;
    margin: 0;
    padding: 0;
    min-width: 0;
    list-style: none;
  }

  .link-item {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    transition: background-color 150ms ease;
    border-radius: var(--br-lg);
    color: inherit;
    text-decoration: none;

    @media (min-width: 900px) {
      flex-direction: row;
      align-items: flex-start;
      gap: 1.15rem;
    }
  }

  .link-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;

    @media (min-width: 900px) {
      position: absolute;
      top: 0;
      left: calc(100% + 0.5rem);
      flex-direction: column;
      flex-shrink: 0;
    }
  }

  .link-item.selected {
    background: oklch(from var(--accent) l c h / 0.06);
    padding: 0.65rem;
    margin: -0.65rem;
  }

  .link-nothumb,
  .link-thumb {
    display: block;
    flex-shrink: 0;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-md);
    background: var(--surface-subtle);
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;

    @media (min-width: 900px) {
      width: 128px;
      height: 82px;
      aspect-ratio: auto;
    }
  }

  .link-nothumb {
    display: none;

    @media (min-width: 900px) {
      display: block;
      background: var(--surface-subtle);
    }
  }

  .link-thumb:hover {
    border-color: var(--border-strong);
  }

  .link-thumb:hover img {
    transform: scale(1.04);
  }

  .link-thumb img {
    display: block;
    transition: transform 200ms ease;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .link-info {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .link-title {
    overflow: hidden;
    color: var(--ink);
    font-weight: 600;
    font-size: 1.05rem;
    line-height: 1.35;
    letter-spacing: -0.01em;
    text-decoration: none;
    text-overflow: ellipsis;
  }

  .link-title:hover {
    color: var(--accent);
  }

  .link-host {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    color: var(--ink-subtle);
    font-size: 0.84rem;
  }

  .inline-action {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--ink-muted);
    font: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  .inline-action:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  .link-details {
    @media (min-width: 900px) {
      display: inline-grid;
      place-items: center;
      width: 2rem;
      height: 2rem;
      font-size: 1.125rem;
    }

    color: var(--ink-muted);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .hidden-badge {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background: var(--surface-subtle);
    padding: 0.05rem 0.5rem;
    color: var(--ink-subtle);
    font-weight: 600;
    font-size: 0.72rem;
  }

  .favicon {
    border-radius: var(--br-sm);
  }

  .link-desc {
    display: -webkit-box;
    line-clamp: 2;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: var(--ink-muted);
    font-size: 0.92rem;
    line-height: 1.55;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.25rem;
  }
</style>
