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
  import Avatar from "./Avatar.svelte";

  let { id, label, preview, loading }: {
    id?: string;
    label: string;
    preview?: string | null;
    loading?: "eager" | "lazy";
  } = $props();

  let image = $state<string | null>(null);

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

<Avatar src={preview === undefined ? image : preview} {label} {loading} class="source-favicon" />

<style>
  :global(.avatar-frame.source-favicon:has(img)) {
    border-radius: 0;
  }

  :global(.avatar-frame.source-favicon img) {
    object-fit: contain;
  }
</style>
