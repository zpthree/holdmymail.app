<script lang="ts">
  import LinkComments from "$lib/components/LinkComments.svelte";
  import LinkImagePreview from "$lib/components/LinkImagePreview.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { publicApi } from "$lib/api";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";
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
        <a href={tagFilterHref(data.feedPath, [tag.name])} class="tag"
          ><TagHash /><span>{tagLabel(tag.name)}</span></a
        >
      {/each}
    </nav>
  {/if}
  <div class="actions">
    <a class="btn btn-black" href={data.url} target="_blank" rel="noopener noreferrer">Open {data.host}</a>
  </div>
  {#key data.linkId}
    <LinkComments
      comments={data.comments}
      currentUsername={data.user?.username ?? null}
      isLinkOwner={Boolean(data.user && data.user.username === data.username)}
      canComment={Boolean(data.token && data.user)}
      loginHref={`/auth/login?next=${encodeURIComponent(data.path)}`}
      onCreate={(body, parentId) =>
        publicApi.createComment(data.username, data.linkId, { body, parentId }, data.token!)}
      onDelete={async (commentId) =>
        (await publicApi.deleteComment(data.username, data.linkId, commentId, data.token!)).deletedIds}
    />
  {/key}
</article>

<style>
  article { max-width: var(--container-width); margin: 2rem auto; padding: 0 1.25rem; display: grid; gap: 1rem; overflow-wrap: anywhere; }
  header { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
  header > a { color: var(--ink-muted); }
  nav, .actions { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; }
</style>
