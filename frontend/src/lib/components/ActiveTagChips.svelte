<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { tagLabel } from "$lib/tagFilter";

  let {
    selected,
    onremove,
    onclear,
    readonly = false,
    class: className = "",
  }: {
    selected: string[];
    onremove?: (name: string) => void;
    onclear?: () => void;
    readonly?: boolean;
    class?: string;
  } = $props();
</script>

{#if selected.length > 0}
  <ul class="active-tag-chips {className}" aria-label="Active tag filters">
    {#each selected as name (name)}
      <li>
        {#if readonly}
          <span class="active-tag-pill">
            <TagHash /><span>{tagLabel(name)}</span>
          </span>
        {:else}
          <button
            type="button"
            class="tag"
            onclick={() => onremove?.(name)}
            aria-label="Remove {name} filter"
          >
            <TagHash /><span>{tagLabel(name)}</span><span
              class="remove"
              aria-hidden="true"><HeroIcon name="x-mark" /></span
            >
          </button>
        {/if}
      </li>
    {/each}
    {#if !readonly}
      <li>
        <button type="button" class="clear-tags" onclick={() => onclear?.()}
          >Clear</button
        >
      </li>
    {/if}
  </ul>
{/if}

<style>
  .active-tag-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.65rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .active-tag-chips .tag {
    font-family: inherit;
  }

  .active-tag-chips .remove {
    margin-left: 0.2rem;
    color: var(--ink-subtle);
  }

  .active-tag-chips .tag:hover .remove {
    color: currentColor;
  }

  .clear-tags {
    cursor: pointer;
    border: 0;
    background: none;
    padding: 0.2rem 0.35rem;
    color: var(--ink-muted);
    font-size: var(--fs-xs);
    font-family: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;

    &:hover {
      color: var(--ink);
    }
  }

  .active-tag-pill {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--border-hairline);
    border-radius: 999px;
    background: var(--surface-subtle);
    padding: 0.25rem 0.7rem;
    color: var(--ink);
    font-weight: 600;
    font-size: var(--fs-xs);
    line-height: 1.3;
    white-space: nowrap;
  }
</style>
