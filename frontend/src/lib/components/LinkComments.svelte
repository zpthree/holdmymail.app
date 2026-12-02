<script lang="ts">
  import type { LinkComment } from "$lib/api";
  import {
    buildCommentTree,
    formatCommentTime,
    MAX_COMMENT_LENGTH,
    type CommentNode,
  } from "$lib/comments";

  let {
    comments: initialComments,
    currentUsername = null,
    isLinkOwner = false,
    canComment = false,
    loginHref,
    onCreate,
    onDelete,
  }: {
    comments: LinkComment[];
    currentUsername?: string | null;
    isLinkOwner?: boolean;
    canComment?: boolean;
    loginHref?: string;
    onCreate: (body: string, parentId?: string) => Promise<LinkComment>;
    onDelete: (commentId: string) => Promise<string[]>;
  } = $props();

  let items = $derived<LinkComment[]>([...initialComments]);
  let tree = $derived<CommentNode[]>(buildCommentTree(items));

  let newBody = $state("");
  let submittingNew = $state(false);
  let formError = $state("");

  let replyingToId = $state<string | null>(null);
  let replyBody = $state("");
  let submittingReply = $state(false);
  let replyError = $state("");

  let confirmingDeleteId = $state<string | null>(null);
  let deletingId = $state<string | null>(null);
  let deleteError = $state("");
  let failedAvatars = $state<Record<string, boolean>>({});

  function markAvatarFailed(url: string) {
    failedAvatars = { ...failedAvatars, [url]: true };
  }

  function displayName(comment: LinkComment): string {
    return comment.firstName || comment.username;
  }

  $effect(() => {
    // Reset transient composer/confirmation state whenever the comment list prop changes
    void initialComments;
    newBody = "";
    formError = "";
    replyingToId = null;
    replyBody = "";
    replyError = "";
    confirmingDeleteId = null;
    deleteError = "";
  });

  function canDelete(comment: LinkComment): boolean {
    if (!currentUsername) return false;
    return isLinkOwner || comment.username === currentUsername;
  }

  function fullDate(ts: number): string {
    return new Date(ts).toLocaleString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }

  async function submitNewComment(e?: Event) {
    e?.preventDefault();
    const trimmed = newBody.trim();
    if (!trimmed || submittingNew) return;
    submittingNew = true;
    formError = "";
    try {
      const created = await onCreate(trimmed);
      items = [...items, created];
      newBody = "";
    } catch (err) {
      formError = err instanceof Error ? err.message : "Failed to post comment";
    } finally {
      submittingNew = false;
    }
  }

  function startReply(commentId: string) {
    if (replyingToId === commentId) {
      replyingToId = null;
      replyBody = "";
      replyError = "";
      return;
    }
    replyingToId = commentId;
    replyBody = "";
    replyError = "";
  }

  async function submitReply(parentId: string, e?: Event) {
    e?.preventDefault();
    const trimmed = replyBody.trim();
    if (!trimmed || submittingReply) return;
    submittingReply = true;
    replyError = "";
    try {
      const created = await onCreate(trimmed, parentId);
      items = [...items, created];
      replyingToId = null;
      replyBody = "";
    } catch (err) {
      replyError = err instanceof Error ? err.message : "Failed to post reply";
    } finally {
      submittingReply = false;
    }
  }

  async function confirmDelete(commentId: string) {
    if (deletingId) return;
    deletingId = commentId;
    deleteError = "";
    try {
      const deletedIds = await onDelete(commentId);
      const removed = new Set(deletedIds);
      items = items.filter((c) => !removed.has(c._id));
      confirmingDeleteId = null;
      if (replyingToId && removed.has(replyingToId)) {
        replyingToId = null;
        replyBody = "";
      }
    } catch (err) {
      deleteError =
        err instanceof Error ? err.message : "Failed to delete comment";
    } finally {
      deletingId = null;
    }
  }

  function handleComposerKeydown(
    e: KeyboardEvent,
    submit: () => void,
  ) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  }
</script>

{#snippet commentItem(node: CommentNode, depth: number)}
  {@const authorLabel = displayName(node)}
  <li class="comment-item" class:nested={depth > 0}>
    <div class="comment-card">
      <div class="comment-meta">
        <span class="comment-avatar" aria-hidden="true">
          {#if node.avatarUrl && !failedAvatars[node.avatarUrl]}
            <img
              src={node.avatarUrl}
              alt=""
              loading="lazy"
              decoding="async"
              onerror={() => markAvatarFailed(node.avatarUrl!)}
            />
          {:else}
            {authorLabel.slice(0, 1).toUpperCase()}
          {/if}
        </span>
        <span class="comment-author">{authorLabel}</span>
        {#if node.isLinkOwner}
          <span class="owner-badge">Author</span>
        {/if}
        <time
          class="comment-time"
          datetime={new Date(node._creationTime).toISOString()}
          title={fullDate(node._creationTime)}
        >
          {formatCommentTime(node._creationTime)}
        </time>
      </div>

      <p class="comment-body">{node.body}</p>

      <div class="comment-actions">
        {#if canComment}
          <button
            type="button"
            class="action-link"
            onclick={() => startReply(node._id)}
          >
            {replyingToId === node._id ? "Cancel" : "Reply"}
          </button>
        {/if}

        {#if canDelete(node)}
          {#if confirmingDeleteId === node._id}
            <span class="confirm-delete">
              <span>
                {node.replies.length > 0
                  ? "Delete comment and replies?"
                  : "Delete comment?"}
              </span>
              <button
                type="button"
                class="action-link danger"
                disabled={deletingId === node._id}
                onclick={() => confirmDelete(node._id)}
              >
                {deletingId === node._id ? "Deleting…" : "Confirm"}
              </button>
              <button
                type="button"
                class="action-link"
                disabled={deletingId === node._id}
                onclick={() => {
                  confirmingDeleteId = null;
                  deleteError = "";
                }}
              >
                Cancel
              </button>
            </span>
          {:else}
            <button
              type="button"
              class="action-link"
              onclick={() => {
                confirmingDeleteId = node._id;
                deleteError = "";
              }}
            >
              Delete
            </button>
          {/if}
        {/if}
      </div>

      {#if replyingToId === node._id}
        <form
          class="reply-form"
          onsubmit={(e) => submitReply(node._id, e)}
        >
          <textarea
            bind:value={replyBody}
            rows="2"
            maxlength={MAX_COMMENT_LENGTH}
            placeholder={`Reply to ${authorLabel}…`}
            aria-label={`Reply to ${authorLabel}`}
            disabled={submittingReply}
            onkeydown={(e) =>
              handleComposerKeydown(e, () => submitReply(node._id))}
          ></textarea>
          <div class="composer-footer">
            {#if replyBody.length >= MAX_COMMENT_LENGTH - 400}
              <span class="char-count">
                {replyBody.length} / {MAX_COMMENT_LENGTH}
              </span>
            {/if}
            <div class="composer-buttons">
              <button
                type="button"
                class="btn btn-white btn-sm"
                disabled={submittingReply}
                onclick={() => {
                  replyingToId = null;
                  replyBody = "";
                  replyError = "";
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                class="btn btn-black btn-sm"
                disabled={submittingReply || !replyBody.trim()}
              >
                {submittingReply ? "Posting…" : "Post reply"}
              </button>
            </div>
          </div>
          {#if replyError}
            <p class="comment-error" role="alert">{replyError}</p>
          {/if}
        </form>
      {/if}
    </div>

    {#if node.replies.length > 0}
      <ul class="comment-replies" class:indent={depth < 4}>
        {#each node.replies as reply (reply._id)}
          {@render commentItem(reply, depth + 1)}
        {/each}
      </ul>
    {/if}
  </li>
{/snippet}

<section class="comments-section" aria-label="Comments">
  <div class="comments-header">
    <h2>
      Comments
      {#if items.length > 0}
        <span class="count">{items.length}</span>
      {/if}
    </h2>
  </div>

  {#if canComment}
    <form class="comment-form" onsubmit={submitNewComment}>
      <textarea
        bind:value={newBody}
        rows="3"
        maxlength={MAX_COMMENT_LENGTH}
        placeholder="Add a comment…"
        aria-label="Add a comment"
        disabled={submittingNew}
        onkeydown={(e) => handleComposerKeydown(e, submitNewComment)}
      ></textarea>
      <div class="composer-footer">
        {#if newBody.length >= MAX_COMMENT_LENGTH - 400}
          <span class="char-count">
            {newBody.length} / {MAX_COMMENT_LENGTH}
          </span>
        {/if}
        <div class="composer-buttons">
          <button
            type="submit"
            class="btn btn-black btn-sm"
            disabled={submittingNew || !newBody.trim()}
          >
            {submittingNew ? "Posting…" : "Post comment"}
          </button>
        </div>
      </div>
      {#if formError}
        <p class="comment-error" role="alert">{formError}</p>
      {/if}
    </form>
  {:else if loginHref}
    <div class="signin-prompt">
      <span>Want to join the conversation?</span>
      <a class="btn btn-white btn-sm" href={loginHref}>Sign in to comment</a>
    </div>
  {/if}

  {#if deleteError}
    <p class="comment-error" role="alert">{deleteError}</p>
  {/if}

  {#if tree.length === 0}
    <p class="empty-comments">
      {canComment ? "No comments yet. Start the conversation." : "No comments yet."}
    </p>
  {:else}
    <ul class="comment-list">
      {#each tree as node (node._id)}
        {@render commentItem(node, 0)}
      {/each}
    </ul>
  {/if}
</section>

<style>
  .comments-section {
    margin-top: 2.25rem;
    border-top: 1px solid var(--border-hairline);
    padding-top: 1.75rem;
  }

  .comments-header {
    margin-bottom: 1rem;
  }

  .comments-header h2 {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    color: var(--ink);
    font-weight: 700;
    font-size: var(--fs-lg);
    letter-spacing: -0.015em;
  }

  .count {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background: var(--surface-subtle);
    padding: 0.05rem 0.55rem;
    color: var(--ink-muted);
    font-weight: 600;
    font-size: var(--fs-xs);
  }

  .comment-form,
  .reply-form {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .comment-form {
    margin-bottom: 1.5rem;
  }

  .reply-form {
    margin-top: 0.75rem;
  }

  textarea {
    border: 1px solid var(--border-strong);
    border-radius: var(--br-md);
    background: var(--surface);
    padding: 0.65rem 0.8rem;
    width: 100%;
    resize: vertical;
    color: var(--ink);
    font: inherit;
    font-size: var(--fs-base);
    line-height: 1.5;

    &:focus {
      outline: none;
      border-color: var(--ink);
      box-shadow: 0 0 0 3px var(--accent-ring);
    }

    &:disabled {
      opacity: 0.65;
    }
  }

  .composer-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
  }

  .composer-buttons {
    display: flex;
    gap: 0.5rem;
    margin-left: auto;
  }

  .char-count {
    color: var(--ink-subtle);
    font-size: var(--fs-xs);
  }

  .btn-sm {
    padding: 0.4rem 0.85rem;
    font-size: var(--fs-sm);
  }

  .signin-prompt {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-md);
    background: var(--surface-subtle);
    padding: 0.8rem 1rem;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
  }

  .empty-comments {
    margin: 0.5rem 0 0;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
  }

  .comment-list,
  .comment-replies {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .comment-replies {
    margin-top: 0.85rem;
  }

  .comment-replies.indent {
    margin-left: 0.75rem;
    border-left: 2px solid var(--border-hairline);
    padding-left: 1rem;

    @media screen and (width > 640px) {
      margin-left: 1rem;
      padding-left: 1.25rem;
    }
  }

  .comment-card {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .comment-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    font-size: var(--fs-sm);
  }

  .comment-avatar {
    display: grid;
    place-items: center;
    flex: none;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-circle);
    background: var(--surface-subtle);
    width: 1.5rem;
    height: 1.5rem;
    overflow: hidden;
    color: var(--ink-muted);
    font-weight: 600;
    font-size: var(--fs-xs);
    line-height: 1;
  }

  .comment-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .comment-author {
    color: var(--ink);
    font-weight: 700;
  }

  .owner-badge {
    border: 1px solid var(--accent-border);
    border-radius: var(--br-full);
    background: var(--accent-tint);
    padding: 0.05rem 0.45rem;
    color: var(--ink);
    font-weight: 600;
    font-size: 0.72rem;
    line-height: 1.3;
  }

  .comment-time {
    color: var(--ink-subtle);
    font-size: var(--fs-xs);
  }

  .comment-body {
    margin: 0;
    color: var(--ink);
    font-size: var(--fs-base);
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .comment-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.85rem;
    margin-top: 0.1rem;
  }

  .action-link {
    cursor: pointer;
    border: none;
    background: none;
    padding: 0;
    color: var(--ink-subtle);
    font: inherit;
    font-weight: 500;
    font-size: var(--fs-xs);

    &:hover:not(:disabled) {
      color: var(--ink);
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    &.danger {
      color: #b91c1c;
    }
  }

  .confirm-delete {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    color: var(--ink-muted);
    font-size: var(--fs-xs);
  }

  .comment-error {
    margin: 0.25rem 0 0;
    color: #b91c1c;
    font-size: var(--fs-sm);
  }
</style>
