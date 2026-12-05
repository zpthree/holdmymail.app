<script lang="ts">
  import type { Snippet } from "svelte";

  let { actions, children }: { actions: Snippet; children: Snippet } = $props();
</script>

<div class="layout">
  <div class="content">
    {@render children()}
  </div>
  <div class="link-actions" role="group" aria-label="Link actions">
    {@render actions()}
  </div>
</div>

<style>
  .layout {
    display: grid;
    gap: 1rem;
  }

  .link-actions {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .content {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  @media (min-width: 900px) {
    .link-actions {
      position: fixed;
      top: 25%;
      left: min(calc(50% + var(--container-width) / 2 + 0.5rem), calc(100% - 3rem));
      flex-direction: column;
    }

    .link-actions > :global(:is(button, a)) {
      display: inline-grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      padding: 0;
      font-size: 1.125rem;
    }
  }
</style>
