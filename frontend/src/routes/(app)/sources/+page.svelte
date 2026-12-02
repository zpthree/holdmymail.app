<script lang="ts">
  import type { Sender } from "$lib/api";
  import SEO from "$lib/components/SEO.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";

  let { data } = $props();

  let senders = $derived<Sender[]>(data.senders);

  // Fallback for browsers without CSS contrast-color(), using the picker's hex colors.
  function contrastInk(color: string) {
    const hex = color.replace(/^#/, "");
    const rgb =
      hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex;
    const [r, g, b] = [0, 2, 4].map((offset) => {
      const channel = parseInt(rgb.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05)
      ? "#000"
      : "#fff";
  }
</script>

<SEO
  path="/sources"
  data={{
    meta_title: "Sources",
    meta_description: "Manage your email sources",
  }}
/>

<div class="sources">
  <header>
    <h1>Sources</h1>
  </header>

  {#if senders.length === 0}
    <div class="empty">
      <p>No sources yet</p>
      <p class="hint">Add senders to manage when their emails get delivered</p>
    </div>
  {:else}
    <ul class="sender-list">
      {#each senders as sender (sender._id)}
        {@const color = sender.color || "#0066cc"}
        <li
          class="sender-item"
          style:--source-color={color}
          style:--fallback-ink={contrastInk(color)}
        >
          <div class="sender-card">
            <div class="sender-header">
              <div class="sender-avatar" aria-hidden="true">
                {(sender.name.trim() || sender.email).charAt(0).toUpperCase()}
              </div>
              {#if sender.tags.length > 0}
                <div class="sender-tags">
                  {#each sender.tags as tag (tag._id)}
                    <a href={tagFilterHref("/inbox", [tag.name])} class="tag"
                      ><TagHash /><span>{tagLabel(tag.name)}</span></a
                    >
                  {/each}
                </div>
              {/if}
            </div>
            <div class="sender-info">
              <a href="/sources/{sender._id}" class="sender-link">
                <span class="sender-name"
                  >{sender.name.trim() || sender.email}</span
                >
              </a>
              <span class="sender-email">{sender.email}</span>
            </div>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .sources {
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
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

  .sender-list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;

    @media (min-width: 640px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (min-width: 960px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    margin: 0;
    padding: 0;
    list-style: none;
  }

  .sender-item {
    display: flex;
    position: relative;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease,
      transform 150ms ease;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    --source-ink: var(--fallback-ink);
    background-color: var(--source-color);
    aspect-ratio: 4 / 3;
    color: var(--source-ink);

    @supports (color: contrast-color(white)) {
      --source-ink: contrast-color(var(--source-color));
    }

    &:focus-within {
      outline: 2px solid var(--ink);
      outline-offset: 3px;
    }

    &:hover {
      transform: scale(1.025);
      box-shadow: 0 12px 26px -20px rgba(0, 0, 0, 0.25);
      border-color: var(--accent);
    }
  }

  .sender-card {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    gap: 1.75rem;
    padding: 1.3rem;
    min-width: 0;
  }

  .sender-link {
    color: inherit;
    text-decoration: none;

    &::after {
      position: absolute;
      inset: 0;
      content: "";
    }
  }

  .sender-header {
    display: flex;
    align-self: stretch;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .sender-avatar {
    display: flex;
    flex-shrink: 0;
    justify-content: center;
    align-items: center;
    border-radius: 50%;
    background-color: var(--source-ink);
    width: 40px;
    height: 40px;
    color: var(--source-color);
    font-weight: 700;
    font-size: 1rem;
  }

  .sender-info {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.4rem;
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .sender-name {
    font-weight: 600;
    font-size: clamp(1.5rem, 2.5vw, 1.875rem);
    line-height: 1.2;
  }

  .sender-email {
    font-size: 0.85rem;
  }

  .tag {
    max-width: 100%;
    color: inherit;
    opacity: 0.85;
    white-space: normal;
    overflow-wrap: anywhere;

    &:hover {
      opacity: 1;
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .tag :global(.tag-hash) {
    stroke: currentColor;
  }

  .sender-tags {
    display: flex;
    position: relative;
    z-index: 1;
    min-width: 0;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 0.5rem;
    max-width: 100%;
  }
</style>
