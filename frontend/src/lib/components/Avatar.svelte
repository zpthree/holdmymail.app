<script lang="ts">
  import type { Snippet } from "svelte";
  import { resolvePublicApiUrl } from "$lib/api";

  let {
    src = null,
    label = "",
    alt = "",
    loading = "eager",
    class: className = "",
    ariaHidden = true,
    fallback,
  }: {
    src?: string | null;
    label?: string;
    alt?: string;
    loading?: "eager" | "lazy";
    class?: string;
    ariaHidden?: boolean;
    fallback?: Snippet;
  } = $props();

  const resolvedSrc = $derived(src?.startsWith("data:image/") ? src : resolvePublicApiUrl(src));
  const initial = $derived([...label.trim()][0]?.toUpperCase() ?? "");

  let failed = $state(false);
  let imgEl = $state<HTMLImageElement | null>(null);

  $effect(() => {
    void resolvedSrc;
    failed = false;
  });

  // Catch SSR 404s that completed before Svelte hydrated and attached onerror
  $effect(() => {
    void resolvedSrc;
    if (imgEl && imgEl.complete && imgEl.naturalWidth === 0) {
      failed = true;
    }
  });
</script>

<span class="avatar-frame {className}" aria-hidden={ariaHidden || undefined}>
  {#if resolvedSrc && !failed}
    <img
      bind:this={imgEl}
      src={resolvedSrc}
      {alt}
      {loading}
      decoding="async"
      referrerpolicy="no-referrer"
      onerror={() => (failed = true)}
    />
  {:else if fallback}
    {@render fallback()}
  {:else}
    {initial}
  {/if}
</span>

<style>
  .avatar-frame {
    display: grid;
    place-items: center;
    flex: none;
    border-radius: var(--br-circle);
    overflow: hidden;
    line-height: 1;
  }

  .avatar-frame img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
