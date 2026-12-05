<script module lang="ts">
  import { senderApi } from "$lib/api";

  const pending = new Map<string, Promise<{ image: string | null }>>();
  function loadFavicon(id: string, token: string) {
    const key = JSON.stringify([token, id]);
    const existing = pending.get(key);
    if (existing) return existing;
    const request = senderApi.favicon(id, token).finally(() => pending.delete(key));
    pending.set(key, request);
    return request;
  }
</script>

<script lang="ts">
  import { page } from "$app/state";
  import { contrastInk } from "$lib/contrastInk";
  import Avatar from "./Avatar.svelte";

  let {
    id,
    label,
    color = "#0066cc",
    preview,
    loading,
    class: className = "",
  }: {
    id?: string;
    label: string;
    color?: string;
    preview?: string | null;
    loading?: "eager" | "lazy";
    class?: string;
  } = $props();

  let image = $state<string | null>(null);
  const resolvedColor = $derived(color || "#0066cc");

  $effect(() => {
    image = null;
    const token = page.data.token;
    if (!id || !token || preview !== undefined) return;
    let active = true;
    loadFavicon(id, token).then((result) => {
      if (active) image = result.image;
    }).catch(() => {});
    return () => { active = false; };
  });
</script>

<span
  class="source-avatar-wrap {className}"
  aria-hidden="true"
  style:--source-color={resolvedColor}
  style:--fallback-ink={contrastInk(resolvedColor)}
>
  <Avatar src={preview === undefined ? image : preview} {label} {loading} class="source-favicon" />
</span>

<style>
  .source-avatar-wrap {
    display: grid;
    flex: none;
    place-items: center;
    border-radius: 50%;
    --source-ink: var(--fallback-ink);
    background-color: var(--source-color);
    width: var(--avatar-size, 2rem);
    height: var(--avatar-size, 2rem);
    color: var(--source-ink);
    font-weight: 700;
    font-size: var(--avatar-font-size, calc(var(--avatar-size, 2rem) * 0.45));
    letter-spacing: 0;

    @supports (color: contrast-color(white)) {
      --source-ink: contrast-color(var(--source-color));
    }

    &:has(:global(img)) {
      border-radius: 0;
      background-color: transparent;
    }

    :global(.avatar-frame) {
      width: 100%;
      height: 100%;
    }
  }

  :global(.avatar-frame.source-favicon:has(img)) {
    border-radius: 0;
  }

  :global(.avatar-frame.source-favicon img) {
    object-fit: contain;
  }
</style>
