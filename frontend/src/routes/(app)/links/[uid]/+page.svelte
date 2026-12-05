<script lang="ts">
  import { safeHttpUrl, safeScreenshotUrl } from "$lib/safeUrl";
  import DeleteLinksButton from "$lib/components/DeleteLinksButton.svelte";
  import LinkComments from "$lib/components/LinkComments.svelte";
  import LinkMediaPreview from "$lib/components/LinkMediaPreview.svelte";
  import LinkVisibilityButton from "$lib/components/LinkVisibilityButton.svelte";
  import { auth } from "$lib/stores/auth";
  import { linkApi, type Link } from "$lib/api";
  import { page } from "$app/stores";
  import { goto } from "$app/navigation";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";

  let { data } = $props();
  let link = $derived<Link | null>(data.link);
  let image = $derived(safeScreenshotUrl(link?.screenshot) || safeHttpUrl(link?.ogImage));
  let error = $state("");
  let deleting = $state(false);
  let updatingVisibility = $state(false);
  let linksPublic = $derived(Boolean(data.user?.linksPublic));

  const uid = $derived($page.params.uid);

  function formatDate(ts: number) {
    return new Date(ts).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }

  function hostname(url: string) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url;
    }
  }

  async function toggleHidden() {
    if (!$auth.token || !uid || !link) return;

    updatingVisibility = true;
    error = "";
    try {
      link = await linkApi.update(uid, { hidden: !link.hidden }, $auth.token);
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to update link";
    } finally {
      updatingVisibility = false;
    }
  }

  async function handleDelete() {
    if (deleting || !uid) return;
    if (!$auth.token) {
      error = "Sign in to delete this link.";
      return;
    }
    error = "";

    deleting = true;
    try {
      await linkApi.delete(uid, $auth.token);
      await goto("/links", { invalidateAll: true });
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to delete link";
      deleting = false;
    }
  }
</script>

<SEO
  path={`/links/${uid}`}
  data={{
    meta_title: link?.title || link?.ogTitle || link?.url || "Link",
    meta_description: "View your saved link",
  }}
/>

<div class="link-detail">
  <div class="back-nav">
    <a href="/links">← Back to Links</a>
    {#if link}
      <div class="header-actions">
        {#if linksPublic && !link.hidden && data.user?.username}
          <ShareButton path={`/feed/${encodeURIComponent(data.user.username)}/links/${link._id}`}
            title={link.title || link.ogTitle || link.url} label="Share link" />
        {/if}
        <LinkVisibilityButton
          hidden={link.hidden}
          linkTitle={link.title || link.ogTitle || link.url}
          disabled={updatingVisibility}
          onclick={toggleHidden}
        />
      </div>
    {/if}
  </div>

  {#if !link}
    <p class="error">Link not found</p>
  {:else}
    <header>
      <h1>{link.title || link.ogTitle || link.url}</h1>
      <div class="meta">
        {#if safeHttpUrl(link.favicon)}
          <img
            src={safeHttpUrl(link.favicon) ?? undefined}
            alt=""
            class="favicon"
            width="16"
            height="16"
            onerror={(e) => {
              const target = e.currentTarget as HTMLImageElement;
              target.style.display = "none";
            }}
          />
        {/if}
        <a
          href={safeHttpUrl(link.url) ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          class="url"
        >
          {link.ogSiteName || hostname(link.url)}
        </a>
        <span class="date">{formatDate(link.publishedAt ?? link._creationTime)}</span>
      </div>
    </header>

    <div class="link-media">
      <LinkMediaPreview
        url={link.url}
        title={link.title || link.ogTitle || link.url}
        {image}
        screenshot={Boolean(safeScreenshotUrl(link.screenshot))}
        alt={link.screenshot ? "Screenshot of the pinned spot" : link.ogTitle || link.title || "Link preview"}
        cropped={!link.screenshot}
      />
    </div>

    {#if link.tags.length > 0}
      <div class="tags">
        {#each link.tags as tag}
          <a href={tagFilterHref("/links", [tag.name])} class="tag"
            ><TagHash /><span>{tagLabel(tag.name)}</span></a
          >
        {/each}
      </div>
    {/if}

    {#if link.description || link.ogDescription}
      <div class="description">
        <p>{link.description || link.ogDescription}</p>
      </div>
    {/if}

    <div class="actions">
      <a
        href={safeHttpUrl(link.url) ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        class="btn btn-white"
      >
        Open Link
      </a>
      <DeleteLinksButton {deleting} onconfirm={handleDelete} />
    </div>

    <p class="visibility">
      {#if link.hidden}
        Hidden from your public feed.
      {:else if linksPublic}
        Visible on your <a href="/feed/{data.user?.username}">public feed</a>.
      {:else}
        Your links feed is private. You can share it from your
        <a href="/user/{data.user?.username}">account settings</a>.
      {/if}
    </p>

    {#if error}
      <p class="error">{error}</p>
    {/if}

    {#key link._id}
      <LinkComments
        comments={data.comments}
        currentUsername={data.user?.username ?? null}
        isLinkOwner={true}
        canComment={Boolean(data.token && data.user)}
        onCreate={(body, parentId) =>
          linkApi.createComment(link!._id, { body, parentId }, data.token!)}
        onDelete={async (commentId) =>
          (await linkApi.deleteComment(link!._id, commentId, data.token!)).deletedIds}
      />
    {/key}
  {/if}
</div>

<style>
  .link-detail {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  .header-actions { display: flex; align-items: center; gap: .4rem; }

  .back-nav {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: .75rem;
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.9rem;
  }

  .back-nav a {
    color: var(--ink-muted);
    font-weight: 500;
    font-size: var(--fs-sm);
    text-decoration: none;

    &:hover {
      color: var(--ink);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  header {
    margin-bottom: 1.25rem;
  }

  h1 {
    margin: 0 0 0.65rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    line-height: 1.18;
    letter-spacing: -0.025em;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem 0.9rem;
    font-size: var(--fs-sm);
  }

  .favicon {
    border-radius: var(--br-sm);
  }

  .url {
    color: var(--ink);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .url,
  .btn.btn-white {
    &::after {
      margin-left: 0.2rem;
      content: "↗";
      font-weight: 700;
      font-size: 0.8em;
    }
  }

  .link-media:not(:empty) {
    display: grid;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  .date {
    color: var(--ink-subtle);
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1.25rem;
  }

  .description {
    margin-bottom: 1.75rem;
    color: var(--ink-muted);
    font-size: 1.02rem;
    line-height: 1.65;
  }

  .description p {
    margin: 0;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem;
  }

  .visibility {
    margin-top: 1.15rem;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
  }

  .visibility a {
    color: var(--ink);
    font-weight: 500;

    &:hover {
      color: var(--accent);
    }
  }

  .error {
    margin-top: 1rem;
  }
</style>
