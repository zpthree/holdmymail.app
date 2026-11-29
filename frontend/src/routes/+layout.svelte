<script lang="ts">
  import "$lib/assets/css/main.css";
  import "nprogress/nprogress.css";
  import { afterNavigate, beforeNavigate } from "$app/navigation";
  import { setAuth } from "$lib/stores/auth";
  import { onMount } from "svelte";
  import type NProgressType from "nprogress";

  let { children, data } = $props();
  let nprogress: typeof NProgressType | null = null;

  $effect(() => {
    setAuth(data.user, data.token);
  });

  beforeNavigate(() => {
    nprogress?.start();
  });

  afterNavigate(() => {
    nprogress?.done();
  });

  onMount(() => {
    void import("nprogress")
      .then((mod) => {
        nprogress = mod.default;
        nprogress.configure({ showSpinner: false, minimum: 0.16 });
      })
      .catch(() => {});
  });
</script>

<div class="app-wrapper" data-theme={data.user?.theme ?? "system"}>
  {@render children()}
</div>

<!-- Portal slot for Modals -->
<div id="modals"></div>

<style>
  .app-wrapper {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }

  :global(#nprogress .bar) {
    background: var(--accent);
    height: 2px;
  }

  :global(#nprogress .peg) {
    box-shadow:
      0 0 10px var(--accent),
      0 0 5px var(--accent);
  }
</style>
