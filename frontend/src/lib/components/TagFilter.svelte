<script lang="ts">
  import ActiveTagChips from "$lib/components/ActiveTagChips.svelte";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import type { LinkTag } from "$lib/api";
  import TagHash from "$lib/components/TagHash.svelte";
  import { tagLabel } from "$lib/tagFilter";

  let {
    tags,
    selected,
    onchange,
    align = "left",
    showChips = true,
  }: {
    tags: LinkTag[];
    /** Selected tag names */
    selected: string[];
    onchange: (names: string[]) => void;
    align?: "left" | "right";
    showChips?: boolean;
  } = $props();

  let details = $state<HTMLDetailsElement>();

  // Keep selected tags visible even if they no longer appear on any link
  let options = $derived.by<string[]>(() => {
    const names = tags.map((t) => t.name);
    const missing = selected.filter((name) => !names.includes(name));
    return [...names, ...missing];
  });

  function toggle(name: string) {
    onchange(
      selected.includes(name)
        ? selected.filter((n) => n !== name)
        : [...selected, name],
    );
  }

  function handleWindowClick(e: MouseEvent) {
    if (details?.open && !details.contains(e.target as Node)) {
      details.open = false;
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && details?.open) {
      details.open = false;
      details.querySelector("summary")?.focus();
    }
  }
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleKeydown} />

<div class="tag-filter">
  <details bind:this={details}>
    <summary class="btn btn-white btn-sm">
      Tags{selected.length > 0 ? ` (${selected.length})` : ""}
      <HeroIcon name="chevron-down" />
    </summary>
    <div
      class="menu"
      class:align-right={align === "right"}
      role="group"
      aria-label="Filter by tags"
    >
      {#if options.length === 0}
        <p class="empty">No tags yet</p>
      {:else}
        {#each options as name (name)}
          <label>
            <input
              type="checkbox"
              checked={selected.includes(name)}
              onchange={() => toggle(name)}
            />
            <span class="option-tag"
              ><TagHash /><span>{tagLabel(name)}</span></span
            >
          </label>
        {/each}
      {/if}
    </div>
  </details>

  {#if showChips}
    <ActiveTagChips
      {selected}
      onremove={toggle}
      onclear={() => onchange([])}
    />
  {/if}
</div>

<style>
  .tag-filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  details {
    position: relative;
  }

  summary {
    list-style: none;
    cursor: pointer;

    &::-webkit-details-marker {
      display: none;
    }
  }

  .menu {
    display: flex;
    position: absolute;
    top: calc(100% + 0.4rem);
    left: 0;
    flex-direction: column;
    z-index: 5;
    box-shadow: 0 14px 32px -12px rgba(0, 0, 0, 0.18);
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    padding: 0.4rem;
    width: max-content;
    min-width: 12.5rem;
    max-width: min(20rem, calc(100vw - 2rem));
    max-height: 18rem;
    overflow-y: auto;

    &.align-right {
      right: 0;
      left: auto;
    }
  }

  .menu label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    cursor: pointer;
    border-radius: var(--br-sm);
    padding: 0.45rem 0.55rem;
    color: var(--ink);
    font-size: var(--fs-sm);

    &:hover {
      background: var(--surface-subtle);
    }
  }

  .menu input {
    accent-color: var(--accent-fill);
  }

  .empty {
    margin: 0;
    padding: 0.45rem 0.55rem;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
  }

  .option-tag {
    display: inline-flex;
    align-items: center;
  }
</style>
