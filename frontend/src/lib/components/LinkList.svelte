<script lang="ts">
  import LinkVisibilityButton from "$lib/components/LinkVisibilityButton.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import type { LinkTag, PublicLink } from "$lib/api";
  import { tagLabel } from "$lib/tagFilter";
  import { safeHttpUrl } from "$lib/safeUrl";

  type ListLink = PublicLink & { hidden?: boolean };

  let {
    links,
    tagHref,
    detailsHref,
    selectMode = false,
    selected = new Set<string>(),
    onToggleSelect,
    onSetHidden,
    pendingVisibility,
  }: {
    links: ListLink[];
    tagHref: (tag: LinkTag) => string;
    /** When set, shows a link to the detail page */
    detailsHref?: (link: ListLink) => string;
    selectMode?: boolean;
    selected?: Set<string>;
    onSetHidden?: (id: string, hidden: boolean) => void;
    pendingVisibility?: ReadonlySet<string>;
    onToggleSelect?: (id: string) => void;
  } = $props();

  type DateGroup = { month: string; day: string; links: ListLink[] };

  let grouped = $derived<DateGroup[]>(groupByDate(links));

  function linkDate(link: ListLink): number {
    return link.publishedAt ?? link._creationTime;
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
              {#if detailsHref}
                <span aria-hidden="true">·</span>
                <a href={detailsHref(link)} class="link-details">Details</a>
              {/if}
              {#if onSetHidden && !selectMode}
                <LinkVisibilityButton
                  hidden={link.hidden}
                  linkTitle={link.title || link.ogTitle || link.url}
                  disabled={pendingVisibility?.has(link._id)}
                  onclick={() => onSetHidden?.(link._id, !link.hidden)}
                />
              {:else if link.hidden}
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
        </li>
      {/each}
    </ul>
  </section>
{/each}

<style>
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
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    transition: background-color 150ms ease;
    border-radius: var(--br-lg);
    color: inherit;
    text-decoration: none;

    @media screen and (width > 768px) {
      flex-direction: row;
      align-items: flex-start;
      gap: 1.15rem;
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

    @media screen and (width > 768px) {
      width: 128px;
      height: 82px;
      aspect-ratio: auto;
    }
  }

  .link-nothumb {
    display: none;

    @media screen and (width > 768px) {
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

  .link-details {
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
