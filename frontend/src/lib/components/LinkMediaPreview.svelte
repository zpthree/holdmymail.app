<script lang="ts">
  import LinkImagePreview from "./LinkImagePreview.svelte";
  import { youtubeEmbedUrl } from "$lib/youtube";

  let { url, title, image, alt, screenshot, cropped = false }: {
    url: string;
    title: string;
    image?: string | null;
    alt: string;
    screenshot: boolean;
    cropped?: boolean;
  } = $props();
  let embed = $derived(youtubeEmbedUrl(url));
</script>

{#if embed}
  <iframe
    src={embed}
    title={`YouTube video: ${title}`}
    loading="lazy"
    referrerpolicy="strict-origin-when-cross-origin"
    allow="encrypted-media; picture-in-picture; fullscreen"
    allowfullscreen
  ></iframe>
{/if}
{#if image && (!embed || screenshot)}
  {#key image}
    <LinkImagePreview src={image} {alt} {cropped} />
  {/key}
{/if}

<style>
  iframe {
    display: block;
    width: min(100%, 42rem);
    height: auto;
    aspect-ratio: 16 / 9;
    border: 0;
    border-radius: var(--br-lg);
  }
</style>
