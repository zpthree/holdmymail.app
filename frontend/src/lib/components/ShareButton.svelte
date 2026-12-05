<script lang="ts">
  import { tooltip } from "$lib/tooltip";
  import LinkActionLabel from "$lib/components/LinkActionLabel.svelte";
  let {
    path,
    title,
    label = "Share",
  }: {
    /** Same-origin path (with query) to share */
    path: string | (() => Promise<string>);
    title: string;
    label?: string;
  } = $props();

  let copied = $state(false);
  let resetTimer: ReturnType<typeof setTimeout> | undefined;

  let preparing = $state(false);
  let error = $state("");

  async function share() {
    error = "";
    let resolvedPath: string;
    try {
      preparing = true;
      resolvedPath = typeof path === "function" ? await path() : path;
    } catch {
      error = "Could not create the share link. Try again.";
      return;
    } finally {
      preparing = false;
    }
    const url = new URL(resolvedPath, window.location.origin).href;

    // Native share sheet on touch devices; clipboard everywhere else
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      copied = true;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => (copied = false), 2000);
    } catch {
      window.prompt("Copy this link:", url);
    }
  }
</script>

<button type="button" class="btn btn-white btn-sm" onclick={share} disabled={preparing} use:tooltip={copied ? "Link copied" : label}>
  <LinkActionLabel icon={copied ? "check" : "share"} label={copied ? "Link copied" : label} />
</button>
{#if error}<span role="alert">{error}</span>{/if}
<span class="hidden-visually" aria-live="polite">
  {copied ? "Link copied to clipboard" : ""}
</span>
