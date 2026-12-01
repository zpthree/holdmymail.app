<script lang="ts">
  import LinkImagePreview from "$lib/components/LinkImagePreview.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import { tagFilterHref } from "$lib/tagFilter";
  let { data } = $props();
  let previewImage = $derived(data.screenshot || data.image);
</script>

<SEO path={data.path} data={{
  meta_title: data.title,
  meta_description: data.description,
  meta_image: { url: data.image || "https://holdmymail.app/share-links.png" },
}} />

<article>
  <header>
    <a href={data.feedPath}>{data.username}’s links</a>
    <ShareButton path={data.path} title={data.title} label="Share link" />
  </header>
  <h1>{data.title}</h1>
  <p>{data.description}</p>
  {#if previewImage}
    {#key previewImage}
      <LinkImagePreview
        src={previewImage}
        alt={data.screenshot ? "Screenshot of the marked page" : ""}
      />
    {/key}
  {/if}
  {#if data.tags.length}
    <nav aria-label="Tags">
      {#each data.tags as tag}
        <a href={tagFilterHref(data.feedPath, [tag.name])}>{tag.name}</a>
      {/each}
    </nav>
  {/if}
  <div class="actions">
    <a class="btn btn-black" href={data.url} target="_blank" rel="noopener noreferrer">Open {data.host}</a>
  </div>
</article>

<style>
  article { max-width: var(--container-width); margin: 2rem auto; padding: 0 1.25rem; display: grid; gap: 1rem; overflow-wrap: anywhere; }
  header { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
  header > a, nav a { color: var(--ink-muted); }
  nav, .actions { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; }
</style>
