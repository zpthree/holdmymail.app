<script lang="ts">
  let { hidden = false, linkTitle, disabled = false, onclick }: {
    hidden?: boolean;
    linkTitle: string;
    disabled?: boolean;
    onclick: () => void;
  } = $props();
  let action = $derived(hidden ? "Show on public feed" : "Hide from public feed");
</script>

<button type="button" class="visibility-toggle" title={action}
  aria-label={action + " — " + linkTitle} {disabled} {onclick}>
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
    {#if hidden}<path d="m3 3 18 18" />{/if}
  </svg>
</button>

<style>
  .visibility-toggle {
    display: inline-grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border: 0;
    border-radius: var(--br-md);
    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
  }

  .visibility-toggle:hover,
  .visibility-toggle:focus-visible {
    background: var(--surface-subtle);
    color: var(--accent);
  }

  .visibility-toggle:disabled {
    opacity: 0.5;
    cursor: wait;
  }
</style>
