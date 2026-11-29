<script lang="ts">
  let {
    path,
    title,
    label = "Share",
  }: {
    /** Same-origin path (with query) to share */
    path: string;
    title: string;
    label?: string;
  } = $props();

  let copied = $state(false);
  let resetTimer: ReturnType<typeof setTimeout> | undefined;

  async function share() {
    const url = new URL(path, window.location.origin).href;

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

<button type="button" class="btn btn-white" onclick={share}>
  {copied ? "Link copied" : label}
</button>
<span class="visually-hidden" aria-live="polite">
  {copied ? "Link copied to clipboard" : ""}
</span>

<style>
  .btn {
    padding: 0.42rem 0.85rem;
    font-size: 0.86rem;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
