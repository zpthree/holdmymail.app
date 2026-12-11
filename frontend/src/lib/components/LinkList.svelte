<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import FavoriteButton from "$lib/components/FavoriteButton.svelte";
  import LinkVisibilityButton from "$lib/components/LinkVisibilityButton.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import type { LinkTag, PublicLink } from "$lib/api";
  import { tagLabel } from "$lib/tagFilter";
  import { displayHostname, safeHttpUrl } from "$lib/safeUrl";
  import { linkCardImageUrl } from "$lib/youtube";

  type ListLink = PublicLink & { hidden?: boolean; favorite?: boolean };

  let {
    links,
    tagHref,
    detailsHref,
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
    selectMode?: boolean;
    selected?: Set<string>;
    onSetHidden?: (id: string, hidden: boolean) => void;
    onFavorite?: (id: string, favorite: boolean) => void;
    pendingFavorites?: ReadonlySet<string>;
    pendingVisibility?: ReadonlySet<string>;
    onToggleSelect?: (id: string) => void;
  } = $props();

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
</script>

<ul class="links-grid">
  {#each links as link (link._id)}
    {@const safeUrl = safeHttpUrl(link.url)}
    {@const detailUrl = detailsHref?.(link)}
    {@const primaryHref = detailUrl ?? safeUrl}
    {@const primaryExternal = !detailUrl && Boolean(safeUrl)}
    {@const cardImage = linkCardImageUrl(link)}
    {@const safeFavicon = safeHttpUrl(link.favicon)}
    {@const titleText = link.title || link.ogTitle || link.url}
    {@const hostText = link.ogSiteName || displayHostname(link.url)}
    {@const showImage = Boolean(cardImage && !failedImages.has(link._id))}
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
              src={cardImage}
              alt=""
              loading="lazy"
              onerror={() => failedImages.add(link._id)}
            />
          </a>
        {:else if showImage}
          <div class="card-thumb">
            <img
              src={cardImage}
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

      {#if (detailUrl && safeUrl) || onFavorite || onSetHidden || link.hidden || link.affiliate}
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
            {#if link.affiliate}
              <span class="affiliate-badge" title="This is an affiliate link"
                >Affiliate</span
              >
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
      border-color: var(--accent-fill);
      background: var(--accent-tint);
      box-shadow: 0 0 0 1px var(--accent-fill);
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
      accent-color: var(--accent-fill);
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

  .hidden-badge,
  .affiliate-badge {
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
</style>
