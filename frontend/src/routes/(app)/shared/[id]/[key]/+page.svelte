<script lang="ts">
  import LinkDetailLayout from "$lib/components/LinkDetailLayout.svelte";
  import LinkMediaPreview from "$lib/components/LinkMediaPreview.svelte";
  import LinkActionLabel from "$lib/components/LinkActionLabel.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";

  let { data } = $props();
</script>

<svelte:head><title>{data.title}</title></svelte:head>

<article>
  <LinkDetailLayout>
    {#snippet actions()}
      <ShareButton path={data.path} title={data.title} label="Share private link" />
      <a class="btn btn-black" href={data.url} target="_blank" rel="noopener noreferrer">
        <LinkActionLabel icon="arrow-top-right-on-square" label="Open link" />
      </a>
    {/snippet}
    <h1>{data.title}</h1>
    <LinkMediaPreview url={data.url} title={data.title} alt={data.screenshot ? "Screenshot of the saved page" : ""} image={data.image} screenshot={data.screenshot} />
    {#if data.description}<p>{data.description}</p>{/if}
  </LinkDetailLayout>
</article>

<style>
  article { max-width: var(--container-width); margin: 2rem auto; padding: 0 1.25rem; }
</style>
