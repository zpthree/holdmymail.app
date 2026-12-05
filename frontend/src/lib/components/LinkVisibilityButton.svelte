<script lang="ts">
  import { tooltip } from "$lib/tooltip";
  let { hidden = false, linkTitle, disabled = false, onclick }: {
    hidden?: boolean;
    linkTitle: string;
    disabled?: boolean;
    onclick: () => void;
  } = $props();
  let action = $derived(hidden ? "Show on public feed" : "Hide from public feed");
</script>

<button type="button" class="btn btn-white visibility-toggle" use:tooltip={action}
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
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: 1px solid var(--border-strong);
  }
</style>
