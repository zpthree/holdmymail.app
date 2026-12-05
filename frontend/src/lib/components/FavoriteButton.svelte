<script lang="ts">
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
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
    fill={favorite ? "currentColor" : "none"} stroke="currentColor" stroke-width="1.7">
    <path d="M12 21 3.7 12.8a5.6 5.6 0 0 1 8.3-7.5 5.6 5.6 0 0 1 8.3 7.5Z" />
  </svg>
</button>

<style>
  .favorite {
    width: 2rem;
    height: 2rem;
    padding: 0;
  }

  .favorite[aria-pressed="true"] {
    color: var(--accent);
  }
</style>
