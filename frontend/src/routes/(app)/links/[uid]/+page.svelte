<script lang="ts">
  import { tooltip } from "$lib/tooltip";
  import { tick } from "svelte";
  import LinkActionLabel from "$lib/components/LinkActionLabel.svelte";
  import LinkDetailLayout from "$lib/components/LinkDetailLayout.svelte";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import LinkSourceUrl from "$lib/components/LinkSourceUrl.svelte";
  import { safeHttpUrl, safeScreenshotUrl } from "$lib/safeUrl";
  import DeleteLinksButton from "$lib/components/DeleteLinksButton.svelte";
  import LinkComments from "$lib/components/LinkComments.svelte";
  import LinkMediaPreview from "$lib/components/LinkMediaPreview.svelte";
  import FavoriteButton from "$lib/components/FavoriteButton.svelte";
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
  let editingUrlFor = $state<string | null>(null);
  let urlDraft = $state("");
  let affiliateDraft = $state(false);
  let urlError = $state("");
  let savingUrl = $state(false);
  let editingTagsFor = $state<string | null>(null);
  let tagDraft = $state("");
  let tagError = $state("");
  let savingTags = $state(false);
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

  let urlInput = $state<HTMLInputElement>();
  let urlButton = $state<HTMLButtonElement>();
  let tagInput = $state<HTMLTextAreaElement>();
  let tagButton = $state<HTMLButtonElement>();

  function closeUrlEditor() {
    editingUrlFor = null;
    urlButton?.focus();
  }

  async function toggleUrlEditor(current: Link) {
    if (editingUrlFor === current._id) {
      closeUrlEditor();
      return;
    }
    editingTagsFor = null;
    urlDraft = current.url;
    affiliateDraft = Boolean(current.affiliate);
    urlError = "";
    editingUrlFor = current._id;
    await tick();
    urlInput?.focus();
    urlInput?.select();
  }

  async function saveUrl(event: SubmitEvent) {
    event.preventDefault();
    const id = editingUrlFor;
    const token = $auth.token || data.token;
    if (!id || id !== link?._id || savingUrl || savingTags || savingFavorite || updatingVisibility || !token) return;

    const trimmed = urlDraft.trim();
    if (!safeHttpUrl(trimmed)) {
      urlError = "A valid http(s) URL is required.";
      return;
    }
    if (trimmed === link.url && affiliateDraft === Boolean(link.affiliate)) {
      closeUrlEditor();
      return;
    }

    savingUrl = true;
    urlError = "";
    try {
      const updated = await linkApi.update(
        id,
        { url: trimmed, affiliate: affiliateDraft },
        token,
      );
      if (link?._id === id) link = updated;
      editingUrlFor = null;
      savingUrl = false;
      await tick();
      urlButton?.focus();
    } catch (err) {
      urlError = err instanceof Error ? err.message : "Failed to save URL";
    } finally {
      savingUrl = false;
    }
  }

  function closeTagEditor() {
    editingTagsFor = null;
    tagButton?.focus();
  }

  async function toggleTagEditor(current: Link) {
    if (editingTagsFor === current._id) {
      closeTagEditor();
      return;
    }
    editingUrlFor = null;
    tagDraft = current.tags.map((tag) => tag.name).join("\n");
    tagError = "";
    editingTagsFor = current._id;
    await tick();
    tagInput?.focus();
  }

  async function saveTags(event: SubmitEvent) {
    event.preventDefault();
    const id = editingTagsFor;
    const token = $auth.token || data.token;
    if (!id || id !== link?._id || savingTags || savingUrl || savingFavorite || updatingVisibility || !token) return;

    const tags = [...new Set(tagDraft.split("\n").map((name) => name.trim()).filter(Boolean))];
    if (tags.length > 50 || tags.some((name) => name.length > 100)) {
      tagError = "Use up to 50 tags with at most 100 characters each.";
      return;
    }
    savingTags = true;
    tagError = "";
    try {
      const updated = await linkApi.update(id, { tags }, token);
      if (link?._id === id) link = updated;
      editingTagsFor = null;
      savingTags = false;
      await tick();
      tagButton?.focus();
    } catch (err) {
      tagError = err instanceof Error ? err.message : "Failed to save tags";
    } finally {
      savingTags = false;
    }
  }

  let savingFavorite = $state(false);

  async function toggleFavorite(current: Link) {
    const token = $auth.token || data.token;
    if (savingFavorite || !token) return;
    savingFavorite = true;
    error = "";
    try {
      const favorite = !current.favorite;
      await linkApi.update(current._id, { favorite }, token);
      if (link?._id === current._id) link = { ...link, favorite };
    } catch {
      error = "Couldn’t update your favorite. Please try again.";
    } finally {
      savingFavorite = false;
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

<svelte:window
  onkeydown={(e) => {
    if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
    if (editingUrlFor === link?._id && !savingUrl) closeUrlEditor();
    else if (editingTagsFor === link?._id && !savingTags) closeTagEditor();
  }}
/>

<SEO
  path={`/links/${uid}`}
  data={{
    meta_title: link?.title || link?.ogTitle || link?.url || "Link",
    meta_description: "View your saved link",
  }}
/>

<div class="link-detail">
  <div class="back-nav">
    <a href="/links"><HeroIcon name="arrow-left" /> Back to Links</a>
  </div>

  {#if !link}
    <p class="error">Link not found</p>
  {:else}
    {@const current = link}
    <LinkDetailLayout>
      {#snippet actions()}
        <a
          href={safeHttpUrl(current.url) ?? undefined}
          target="_blank"
          rel="noopener noreferrer"
          class="btn btn-white" use:tooltip={"Open link"}
        >
          <LinkActionLabel icon="arrow-top-right-on-square" label="Open Link" />
        </a>
        <FavoriteButton favorite={current.favorite} title={current.title || current.ogTitle || current.url}
          disabled={savingFavorite || updatingVisibility || savingTags || savingUrl} onclick={() => toggleFavorite(current)} />
        <LinkVisibilityButton
          hidden={current.hidden}
          linkTitle={current.title || current.ogTitle || current.url}
          disabled={updatingVisibility || savingTags || savingUrl || savingFavorite}
          onclick={toggleHidden}
        />
        <div class="popover-action">
          <button type="button" class="btn btn-white" bind:this={urlButton}
            use:tooltip={"Edit URL"}
            aria-expanded={editingUrlFor === current._id}
            disabled={savingUrl || savingTags || savingFavorite || updatingVisibility}
            onclick={() => toggleUrlEditor(current)}>
            <LinkActionLabel icon="link" label="Edit URL" />
          </button>
          {#if editingUrlFor === current._id}
            <form class="popover-editor url-editor" novalidate onsubmit={saveUrl}>
              <label for="link-url">URL</label>
              <input id="link-url" type="url" required bind:this={urlInput} bind:value={urlDraft} disabled={savingUrl} />
              <label class="checkbox-field">
                <input type="checkbox" bind:checked={affiliateDraft} disabled={savingUrl} />
                <span>Affiliate link</span>
              </label>
              <div class="actions">
                <button class="btn btn-white" disabled={savingUrl || updatingVisibility || savingTags || savingFavorite}>
                  {savingUrl ? "Saving…" : "Save URL"}
                </button>
                <button type="button" class="btn btn-white" disabled={savingUrl} onclick={closeUrlEditor}>Cancel</button>
              </div>
              {#if urlError}<p class="error" role="alert">{urlError}</p>{/if}
            </form>
          {/if}
        </div>
        <div class="popover-action">
          <button type="button" class="btn btn-white" bind:this={tagButton}
            use:tooltip={current.tags.length ? "Edit tags" : "Add tags"}
            aria-expanded={editingTagsFor === current._id}
            disabled={savingTags || savingUrl || savingFavorite || updatingVisibility} onclick={() => toggleTagEditor(current)}>
            <LinkActionLabel icon="tag" label={current.tags.length ? "Edit tags" : "Add tags"} />
          </button>
          {#if editingTagsFor === current._id}
            <form class="popover-editor" onsubmit={saveTags}>
              <label for="link-tags">Tags (one per line)</label>
              <textarea id="link-tags" rows="3" bind:this={tagInput} bind:value={tagDraft} disabled={savingTags}></textarea>
              <div class="actions">
                <button class="btn btn-white" disabled={savingTags || savingUrl || updatingVisibility || savingFavorite}>
                  {savingTags ? "Saving…" : "Save tags"}
                </button>
                <button type="button" class="btn btn-white" disabled={savingTags} onclick={closeTagEditor}>Cancel</button>
              </div>
              {#if tagError}<p class="error" role="alert">{tagError}</p>{/if}
            </form>
          {/if}
        </div>
        {#if linksPublic && !current.hidden && data.user?.username}
          <ShareButton path={`/feed/${encodeURIComponent(data.user.username)}/links/${current._id}`}
            title={current.title || current.ogTitle || current.url} label="Share link" />
        {:else if data.token}
          <ShareButton path={async () => {
            const { key } = await linkApi.createPrivateShare(current._id, data.token!);
            return `/shared/${current._id}/${key}`;
          }} title={current.title || current.ogTitle || current.url} label="Share private link" />
        {/if}
        <DeleteLinksButton {deleting} onconfirm={handleDelete} />
      {/snippet}
      <header>
        <h1>{link.title || link.ogTitle || link.url}</h1>
        <div class="meta">
          <LinkSourceUrl url={link.url} favicon={link.favicon} affiliate={link.affiliate} />
          <span class="date">{formatDate(link.publishedAt ?? link._creationTime)}</span>
        </div>
      </header>

      <div class="link-media">
        <LinkMediaPreview
          url={link.url}
          title={link.title || link.ogTitle || link.url}
          {image}
          screenshot={Boolean(safeScreenshotUrl(link.screenshot))}
          alt={link.screenshot ? "Screenshot of the saved page" : link.ogTitle || link.title || "Link preview"}
          cropped={!link.screenshot}
        />
      </div>

      {#if link.tags.length}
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
    </LinkDetailLayout>
  {/if}
</div>

<style>
  .link-detail {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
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
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.35rem;
    font-size: var(--fs-sm);
  }


  .link-media:not(:empty) {
    display: grid;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  .date {
    color: var(--ink-subtle);
  }

  .popover-editor {
    display: grid;
    gap: 0.5rem;
    position: absolute;
    z-index: 1;
    bottom: calc(100% + 0.5rem);
    left: 0;
    width: min(18rem, 100%);
    padding: 1rem;
    background: var(--surface);
    border: 1px solid var(--border-strong);
  }

  .url-editor {
    width: min(24rem, 100%);
  }

  .popover-editor input:not([type="checkbox"]),
  .popover-editor textarea {
    width: 100%;
  }

  .checkbox-field {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    justify-self: start;
    cursor: pointer;
    font-size: var(--fs-sm);
    font-weight: 500;
  }

  .checkbox-field input[type="checkbox"] {
    width: 1rem;
    height: 1rem;
    margin: 0;
    cursor: pointer;
    accent-color: var(--accent-fill);
  }

  .popover-editor textarea {
    resize: vertical;
  }

  @media (min-width: 900px) {
    .popover-action { position: relative; }

    .popover-action > button {
      width: 2.5rem;
      height: 2.5rem;
      padding: 0;
      font-size: 1.125rem;
    }

    .popover-editor {
      inset: 0 calc(100% + 0.5rem) auto auto;
      width: 18rem;
      max-height: 50dvh;
      overflow-y: auto;
    }

    .url-editor {
      width: 24rem;
    }
  }

  .tags {
    align-items: center;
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
