<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import { tooltip } from "$lib/tooltip";

  let { favorite = false, title, disabled = false, onclick }: {
    favorite?: boolean;
    title: string;
    disabled?: boolean;
    onclick: () => void;
  } = $props();
</script>

<button type="button" class="btn btn-white favorite" {onclick} {disabled}
  aria-label={`Favorite ${title}`} aria-pressed={favorite}
  use:tooltip={favorite ? "Remove from favorites" : "Add to favorites"}>
  <HeroIcon
    name="heart"
    size={18}
    strokeWidth={1.7}
    fill={favorite ? "currentColor" : "none"}
  />
</button>

<style>
  .favorite {
    width: 2rem;
    height: 2rem;
    padding: 0;
  }

  .favorite[aria-pressed="true"] {
    color: var(--accent-fill);
  }
</style>
