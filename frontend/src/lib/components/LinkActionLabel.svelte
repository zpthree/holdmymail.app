<script lang="ts">
  import type { ComponentProps } from "svelte";
  import HeroIcon from "./HeroIcon.svelte";

  let { icon, label }: { icon: ComponentProps<typeof HeroIcon>["name"]; label: string } = $props();
</script>

<span class="icon"><HeroIcon name={icon} /></span>
<span class="label">{label}</span>

<style>
  .icon { display: none; }

  @media (min-width: 900px) {
    :global(.link-actions) .icon { display: inline-flex; }
    :global(.link-actions) .label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
