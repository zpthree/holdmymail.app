<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import { displayUrl as formatDisplayUrl, safeHttpUrl } from "$lib/safeUrl";

  let {
    url,
    favicon = null,
    affiliate = false,
  }: {
    url: string;
    favicon?: string | null;
    affiliate?: boolean;
  } = $props();

  let safeUrl = $derived(safeHttpUrl(url));
  let safeFavicon = $derived(safeHttpUrl(favicon));
  let label = $derived(safeUrl ? formatDisplayUrl(safeUrl) : "");
</script>

{#if safeUrl}
  <div class="source-url">
    {#if safeFavicon}
      <img
        src={safeFavicon}
        alt=""
        class="favicon"
        width="16"
        height="16"
        onerror={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = "none";
        }}
      />
    {/if}
    <a href={safeUrl} target="_blank" rel="noopener noreferrer" title={label}>
      <span class="url-text">{label}</span>
      <HeroIcon name="arrow-top-right-on-square" />
    </a>
    {#if affiliate}
      <span class="affiliate-note" title="This is an affiliate link">Affiliate link</span>
    {/if}
  </div>
{/if}

<style>
  .source-url {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
    font-size: var(--fs-sm);
    line-height: 1.45;
  }

  .favicon {
    flex-shrink: 0;
    border-radius: var(--br-sm);
  }

  a {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-width: 0;
    max-width: 100%;
    color: var(--accent);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--accent);
    }

    &:hover .url-text {
      text-decoration-thickness: 2px;
    }
  }

  .url-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-decoration: underline;
    text-decoration-style: solid;
    text-decoration-color: var(--accent);
    text-underline-offset: 3px;
    text-decoration-thickness: 1.5px;
  }

  .affiliate-note {
    flex-shrink: 0;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background: var(--surface-subtle);
    padding: 0.05rem 0.5rem;
    color: var(--ink-subtle);
    font-weight: 600;
    font-size: 0.72rem;
    white-space: nowrap;
  }
</style>
