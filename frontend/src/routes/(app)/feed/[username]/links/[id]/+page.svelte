<script lang="ts">
  import { tooltip } from "$lib/tooltip";
  import LinkActionLabel from "$lib/components/LinkActionLabel.svelte";
  import LinkDetailLayout from "$lib/components/LinkDetailLayout.svelte";
  import Avatar from "$lib/components/Avatar.svelte";
  import LinkComments from "$lib/components/LinkComments.svelte";
  import LinkMediaPreview from "$lib/components/LinkMediaPreview.svelte";
  import LinkSourceUrl from "$lib/components/LinkSourceUrl.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { publicApi } from "$lib/api";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";
  let { data } = $props();
  let previewImage = $derived(data.screenshot || data.image);
  let displayName = $derived(data.firstName || data.username);
</script>

<SEO path={data.path} data={{
  meta_title: data.title,
  meta_description: data.description,
  meta_image: { url: data.image || "https://holdmymail.app/share-links.png" },
}} />

<article>
  <header>
    <a class="feed-link" href={data.feedPath}>
      <Avatar src={data.avatarUrl} label={displayName} class="feed-avatar" />
      <span>{displayName}’s links</span>
    </a>
  </header>
  <LinkDetailLayout>
    {#snippet actions()}
      <a class="btn btn-black" href={data.url} target="_blank" rel="noopener noreferrer" use:tooltip={`Open ${data.host}`}>
        <LinkActionLabel icon="arrow-top-right-on-square" label={`Open ${data.host}`} />
      </a>
      <ShareButton path={data.path} title={data.title} label="Share link" />
    {/snippet}
    <div class="link-content">
      <div class="link-header">
        <h1>{data.title}</h1>
        <LinkSourceUrl url={data.url} favicon={data.favicon} affiliate={data.affiliate} />
      </div>
      <LinkMediaPreview
        url={data.url}
        title={data.title}
        image={previewImage}
        screenshot={Boolean(data.screenshot)}
        alt={data.screenshot ? "Screenshot of the marked page" : ""}
      />
      {#if data.tags.length}
        <nav aria-label="Tags">
          {#each data.tags as tag}
            <a href={tagFilterHref(data.feedPath, [tag.name])} class="tag"
              ><TagHash /><span>{tagLabel(tag.name)}</span></a
            >
          {/each}
        </nav>
      {/if}
      <p>{data.description}</p>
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
    </div>
  </LinkDetailLayout>
</article>

<style>
  article { max-width: var(--container-width); margin: 2rem auto; padding: 0 1.25rem; display: grid; gap: 1rem; overflow-wrap: anywhere; }
  header { display: flex; align-items: center; justify-content: space-between; gap: .75rem; }
  header > a { color: var(--ink-muted); }
  .feed-link { display: inline-flex; align-items: center; gap: .45rem; }
  .feed-link :global(.feed-avatar) {
    border: 1px solid var(--border-hairline);
    background: var(--surface-subtle);
    width: 1.5rem;
    height: 1.5rem;
    color: var(--ink-muted);
    font-weight: 600;
    font-size: var(--fs-xs);
  }
  .link-content { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
  .link-header { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.5rem; }
  .link-header h1 { margin: 0; }
  nav { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; }
</style>
