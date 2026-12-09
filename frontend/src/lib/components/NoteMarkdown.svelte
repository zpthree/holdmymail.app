<script lang="ts">
  import { onMount } from "svelte";
  import { renderMarkdown, stripMarkdown } from "$lib/markdown";

  let { body, title = "" }: { body: string; title?: string } = $props();

  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });

  const normalizedBody = $derived.by(() => {
    const trimmed = body.trimStart();
    const firstLine = trimmed.split("\n", 1)[0] ?? "";
    const h1Match = firstLine.match(/^#\s+(.+)$/);
    return title &&
      h1Match &&
      h1Match[1].trim().toLowerCase() === title.trim().toLowerCase()
      ? trimmed.slice(firstLine.length).trimStart()
      : body;
  });

  const renderedHtml = $derived(mounted ? renderMarkdown(normalizedBody) : "");
  const ssrFallback = $derived(stripMarkdown(normalizedBody.slice(0, 1200)).slice(0, 320));
</script>

<div class="note-body">
  {#if mounted}
    {@html renderedHtml}
  {:else}
    <p class="note-ssr-placeholder">{ssrFallback}</p>
  {/if}
</div>

<style>
  .note-body {
    color: var(--ink);
    font-size: 1rem;
    line-height: 1.7;
  }
  .note-body :global(> :first-child) {
    margin-top: 0;
  }
  .note-body :global(> :last-child) {
    margin-bottom: 0;
  }
  .note-body :global(h1),
  .note-body :global(h2),
  .note-body :global(h3),
  .note-body :global(h4) {
    color: var(--ink);
    line-height: 1.3;
    margin: 1.5rem 0 0.6rem;
  }
  .note-body :global(h2) {
    font-size: 1.35rem;
    padding-bottom: 0.35rem;
    border-bottom: 1px solid var(--border-hairline);
  }
  .note-body :global(h3) {
    font-size: 1.1rem;
  }
  .note-body :global(p) {
    margin: 0 0 1rem;
    color: var(--ink-muted);
  }
  .note-body :global(ul),
  .note-body :global(ol) {
    margin: 0 0 1rem;
    padding-left: 1.4rem;
    color: var(--ink-muted);
  }
  .note-body :global(li) {
    margin-bottom: 0.4rem;
  }
  .note-body :global(strong) {
    color: var(--ink);
    font-weight: 600;
  }
  .note-body :global(a) {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .note-body :global(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.85em;
    padding: 0.15em 0.38em;
    border-radius: 4px;
    background: var(--surface-subtle);
    border: 1px solid var(--border-hairline);
    color: var(--ink);
  }
  .note-body :global(pre) {
    margin: 1rem 0;
    padding: 0.9rem 1rem;
    border-radius: 8px;
    background: var(--surface-subtle);
    border: 1px solid var(--border-hairline);
    overflow-x: auto;
  }
  .note-body :global(pre code) {
    padding: 0;
    border: none;
    background: transparent;
    font-size: 0.84rem;
    line-height: 1.55;
  }
  .note-body :global(blockquote) {
    margin: 1rem 0;
    padding: 0.25rem 0 0.25rem 1rem;
    border-left: 3px solid var(--border-strong);
    color: var(--ink-subtle);
  }
  .note-body :global(hr) {
    border: none;
    border-top: 1px solid var(--border-hairline);
    margin: 1.5rem 0;
  }
  .note-body :global(table) {
    width: 100%;
    border-collapse: collapse;
    margin: 1.25rem 0;
    font-size: 0.92rem;
    display: block;
    overflow-x: auto;
  }
  .note-body :global(th),
  .note-body :global(td) {
    padding: 0.55rem 0.75rem;
    border: 1px solid var(--border-hairline);
    text-align: left;
  }
  .note-body :global(th) {
    background: var(--surface-subtle);
    color: var(--ink);
    font-weight: 600;
  }
  .note-body :global(td) {
    color: var(--ink-muted);
  }
  .note-body :global(input[type="checkbox"]) {
    margin-right: 0.45rem;
    accent-color: var(--accent);
  }
  .note-body :global(img) {
    max-width: 100%;
    height: auto;
    border-radius: 6px;
  }
</style>
