<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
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
  <HeroIcon name={hidden ? "eye-slash" : "eye"} size={18} strokeWidth={1.7} />
</button>

<style>
  .visibility-toggle {
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: 1px solid var(--border-strong);
  }
</style>
