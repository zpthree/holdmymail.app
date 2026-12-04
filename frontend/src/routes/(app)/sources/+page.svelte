<script lang="ts">
  import SourceAvatar from "$lib/components/SourceAvatar.svelte";
  import type { Sender } from "$lib/api";
  import SEO from "$lib/components/SEO.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { contrastInk } from "$lib/contrastInk";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";

  let { data } = $props();

  let senders = $derived<Sender[]>(data.senders);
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
          <div class="sender-row">
            <div class="sender-avatar" aria-hidden="true">
              <SourceAvatar id={sender._id} label={sender.name.trim() || sender.email} loading="lazy" />
            </div>
            <div class="sender-info">
              <a href="/sources/{sender._id}" class="sender-link">
                <span class="sender-name"
                  >{sender.name.trim() || sender.email}</span
                >
              </a>
              <span class="sender-email">{sender.email}</span>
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
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .sources {
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1.75rem;
    border-bottom: 4px double var(--ink);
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
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .sender-item {
    position: relative;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease,
      transform 150ms ease;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    color: var(--ink);

    &:focus-within {
      outline: 2px solid var(--ink);
      outline-offset: 3px;
    }

    &:hover {
      transform: translateY(-1px);
      box-shadow: 0 12px 26px -20px rgba(0, 0, 0, 0.25);
      border-color: var(--accent);
    }
  }

  .sender-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1rem;
    padding: 0.9rem 1.15rem;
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

  .sender-avatar :global(.avatar-frame) {
    width: 100%;
    height: 100%;
  }

  .sender-avatar {
    display: flex;
    flex-shrink: 0;
    justify-content: center;
    align-items: center;
    border-radius: 50%;
    --source-ink: var(--fallback-ink);
    background-color: var(--source-color);
    width: 32px;
    height: 32px;
    color: var(--source-ink);
    font-weight: 700;
    font-size: 0.9rem;

    @supports (color: contrast-color(white)) {
      --source-ink: contrast-color(var(--source-color));
    }

    &:has(:global(img)) {
      border-radius: 0;
      background-color: transparent;
    }
  }

  .sender-info {
    display: flex;
    flex: 1 1 14rem;
    flex-direction: column;
    min-width: 0;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .sender-name {
    font-weight: 600;
    font-size: 0.98rem;
  }

  .sender-email {
    color: var(--ink-subtle);
    font-size: 0.84rem;
  }

  .tag {
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;

    &:hover {
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .sender-tags {
    display: flex;
    position: relative;
    z-index: 1;
    min-width: 0;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 0.45rem;
    max-width: 100%;
  }
</style>
