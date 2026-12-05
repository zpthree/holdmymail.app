<script lang="ts">
  let {
    hasMore,
    loading,
    onclick,
    label = "Load More",
    loadingLabel = "Loading…",
  }: {
    hasMore: boolean;
    loading: boolean;
    onclick: () => void;
    label?: string;
    loadingLabel?: string;
  } = $props();
</script>

{#if hasMore}
  <div class="load-more">
    <button type="button" class="btn btn-black" {onclick} disabled={loading}>
      {loading ? loadingLabel : label}
    </button>
  </div>
{/if}

<style>
  .load-more {
    display: flex;
    justify-content: center;
    padding: 1.5rem 0 0;
  }
</style>
