<script lang="ts">
  import SourceAvatar from "$lib/components/SourceAvatar.svelte";
  import { sourceFavicon } from "$lib/sourceFavicon";
  import { tick } from "svelte";
  import { contrastInk } from "$lib/contrastInk";
  import CloseIcon from "$lib/components/CloseIcon.svelte";
  import { auth } from "$lib/stores/auth";
  import { emailApi, type Email } from "$lib/api";
  import {
    invalidateCachedEmail,
    updateCachedEmail,
  } from "$lib/stores/emailCache";
  import { page } from "$app/stores";
  import { goto } from "$app/navigation";
  import SEO from "$lib/components/SEO.svelte";
  import EmailFrame from "$lib/components/EmailFrame.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";
  import { safeRelativePath } from "$lib/safeUrl";

  let {
    data,
    shallow = false,
    onRead,
    onClose,
  }: {
    data: { email: Email | null; from?: string | null };
    shallow?: boolean;
    onClose?: () => void;
    onRead?: (id: string) => void;
  } = $props();
  let scheduledOverride = $state<{ id: string; time: number } | null>(null);
  let email = $derived<(Email & { scheduledFor?: number }) | null>(
    data.email
      ? {
          ...data.email,
          ...(scheduledOverride && scheduledOverride.id === data.email._id
            ? { scheduledFor: scheduledOverride.time }
            : {}),
        }
      : null,
  );
  let error = $state("");
  let deleting = $state(false);
  let showSchedule = $state(false);
  let scheduleDate = $state("");
  let scheduleTime = $state("09:00");
  let scheduling = $state(false);

  const uid = $derived(email?._id ?? $page.params.uid);
  const backHref = $derived(safeRelativePath(data.from, "/inbox"));
  const backLabel = $derived(
    backHref.startsWith("/sources")
      ? "Back to Source"
      : backHref.startsWith("/digests")
        ? "Back to Digest"
        : "Back to Inbox",
  );

  // mark email as read when page actually loads (not during preload)
  $effect(() => {
    if (email && !email.read && $auth.token && uid) {
      const id = uid;
      const token = $auth.token;
      emailApi.markRead(id, token).then(() => {
        if ($auth.token !== token) return;
        updateCachedEmail(id, { read: true });
        onRead?.(id);
      }).catch(() => {});
    }
  });

  let modalActions = $state<HTMLDivElement>();
  let scheduleForm = $state<HTMLFormElement>();
  let scheduleInput = $state<HTMLInputElement>();
  let scheduleOnLeft = $state(false);

  function updateSchedulePlacement() {
    if (!modalActions) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const formWidth = scheduleForm?.offsetWidth || 16 * rem;
    const spaceRight =
      document.documentElement.clientWidth - modalActions.getBoundingClientRect().right;
    scheduleOnLeft = spaceRight < formWidth + rem;
  }

  $effect(() => {
    if (!showSchedule || !onClose) return;
    updateSchedulePlacement();
    window.addEventListener("resize", updateSchedulePlacement);
    return () => window.removeEventListener("resize", updateSchedulePlacement);
  });

  async function toggleSchedule() {
    if (!showSchedule && onClose) {
      updateSchedulePlacement();
    }
    showSchedule = !showSchedule;
    if (showSchedule && onClose) {
      await tick();
      scheduleInput?.focus();
    }
  }

  async function handleDelete() {
    if (!$auth.token || !uid || !confirm("Delete this email?")) return;

    deleting = true;
    try {
      await emailApi.delete(uid, $auth.token);
      invalidateCachedEmail(uid);
      goto("/inbox");
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to delete email";
      deleting = false;
    }
  }

  async function handleSchedule(e: SubmitEvent) {
    e.preventDefault();
    if (!$auth.token || !uid || !scheduleDate) return;

    scheduling = true;
    try {
      const scheduledDateObj = new Date(`${scheduleDate}T${scheduleTime}`);
      const scheduledFor = scheduledDateObj.toISOString();
      await emailApi.schedule([uid], scheduledFor, $auth.token);
      const scheduledMs = scheduledDateObj.getTime();
      scheduledOverride = { id: uid, time: scheduledMs };
      updateCachedEmail(uid, { scheduledFor: scheduledMs });
      showSchedule = false;
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to schedule email";
    } finally {
      scheduling = false;
    }
  }

  function formatDate(dateStr: string) {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: $auth.user?.timezone || undefined,
    });
  }
</script>

<SEO
  path={`/inbox/${uid}`}
  data={{
    meta_title: email?.subject || "Inbox",
    meta_description: "View your email",
  }}
/>

{#snippet emailTags()}
  {#if email?.tags?.length}
    <div class="tags">
      {#each email.tags as tag (tag._id)}
        <a href={tagFilterHref("/inbox", [tag.name])} class="tag">
          <TagHash /><span>{tagLabel(tag.name)}</span>
        </a>
      {/each}
    </div>
  {/if}
{/snippet}

{#snippet sender()}
  {#if email}
    {#if email.senderId}
      <a class="sender-link" href={`/sources/${email.senderId}`}>{email.fromName} &lt;{email.fromEmail}&gt;</a>
    {:else}
      <span>{email.fromName} &lt;{email.fromEmail}&gt;</span>
    {/if}
  {/if}
{/snippet}

{#snippet scheduler()}
  <form
    class="schedule-form"
    class:align-left={onClose && scheduleOnLeft}
    bind:this={scheduleForm}
    aria-labelledby="schedule-email-heading"
    onsubmit={handleSchedule}
  >
    <h2 id="schedule-email-heading">Schedule email</h2>
    <div class="schedule-fields">
      <label>
        Date
        <input type="date" bind:this={scheduleInput} bind:value={scheduleDate} required />
      </label>
      <label>
        Time
        <input type="time" bind:value={scheduleTime} required />
      </label>
      <button type="submit" disabled={scheduling}>
        {scheduling ? "Scheduling..." : "Confirm"}
      </button>
    </div>
    {#if email?.scheduledFor}
      <p class="scheduled-info">
        Currently scheduled for {formatDate(
          new Date(email.scheduledFor).toISOString(),
        )}
      </p>
    {/if}
  </form>
{/snippet}

{#snippet emailActions()}
  {#if email}
    <button
      type="button"
      class="btn btn-white"
      onclick={toggleSchedule}
      aria-expanded={showSchedule}
      title={showSchedule ? "Cancel scheduling" : "Schedule"}
    >
      {#if onClose}
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M7 3v5m10-5v5M3 11h18" />
        </svg>
      {/if}
      <span>{showSchedule ? "Cancel" : "Schedule"}</span>
    </button>
    {#if showSchedule && onClose}
      {@render scheduler()}
    {/if}
    <button type="button" class="btn btn-accent" onclick={handleDelete} disabled={deleting} title="Delete">
      {#if onClose}
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
        </svg>
      {/if}
      <span>{deleting ? "Deleting..." : "Delete"}</span>
    </button>
  {/if}
{/snippet}

{#if onClose}
  <div class="modal-actions" bind:this={modalActions} role="group" aria-label="Email actions">
    {@render emailActions()}
    <button type="button" class="btn btn-black close-email" onclick={onClose} title="Close email">
      <CloseIcon />
      <span>Close</span>
    </button>
  </div>
{/if}

<div class="email-container" class:email-panel={!!onClose}>
  {#if !onClose}
    <nav>
      {#if !shallow}
        <a href={backHref} class="back">← {backLabel}</a>
      {/if}
      <div class="actions">{@render emailActions()}</div>
    </nav>
  {/if}

  <header class="page-title">
    <h1>{email?.subject}</h1>
    {#if onClose && email}
      {@const sourceId = email.source?.id ?? email.senderId}
      {@const name = (email.source?.name || email.fromName || "").trim()}
      {@const displayName = name && !/[^\s@]+@[^\s@]+/.test(name) ? name : "Unnamed source"}
      {@const color = email.source?.color || "#0066cc"}
      {#snippet sourceLabel()}
        <span class="source-avatar" aria-hidden="true" style:--source-color={color} style:color={contrastInk(color)}>
          <SourceAvatar id={sourceId} preview={sourceId ? undefined : sourceFavicon(email.fromEmail)} label={displayName} />
        </span>
        {displayName}
      {/snippet}
      <div class="meta byline">
        <time datetime={email.date}>{formatDate(email.date)}</time>
        {#if sourceId}
          <a class="source-label sender-link" href={`/sources/${sourceId}`}>{@render sourceLabel()}</a>
        {:else}
          <span class="source-label">{@render sourceLabel()}</span>
        {/if}
        {@render emailTags()}
      </div>
    {/if}
  </header>

  <div class="email-view">
    {#if showSchedule && !onClose}
      {@render scheduler()}
    {/if}

    {#if error}
      <div class="error">{error}</div>
    {:else if email}
      <article>
        {#if !onClose}
          <header class="meta">
            <div><strong>From:</strong> {@render sender()}</div>
            <div><strong>To:</strong> {email.to}</div>
            <div><strong>Date:</strong> {formatDate(email.date)}</div>
            {@render emailTags()}
          </header>
        {/if}

        <div class="body">
          {#if email.htmlBody}
            <EmailFrame html={email.htmlBody} title="Email content" />
          {:else}
            <pre>{email.textBody ?? ""}</pre>
          {/if}
        </div>
      </article>
    {:else}
      <div class="error">Email not found</div>
    {/if}
  </div>
</div>

<style>
  .modal-actions {
    position: absolute;
    top: 0;
    left: calc(100% + 0.5rem);
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .modal-actions .schedule-form {
    position: absolute;
    top: 0;
    left: calc(100% + 0.5rem);
    width: 16rem;
    max-width: calc(100vw - 5rem);
    margin: 0;
  }

  .modal-actions .schedule-form.align-left {
    left: auto;
    right: calc(100% + 0.5rem);
  }

  .modal-actions .btn {
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
  }

  .modal-actions span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .close-email {
    background-color: light-dark(#111, white);
    border-color: light-dark(#111, white);
    color: light-dark(white, #111);
  }

  .close-email:hover:not(:disabled) {
    background-color: light-dark(var(--surface-subtle), #eee);
    border-color: var(--ink);
    color: #111;
  }

  @media (max-width: 767px) {
    .modal-actions {
      position: fixed;
      flex-direction: row;
      inset: auto 0 0;
      justify-content: center;
      gap: 0.75rem;
      padding: 0.25rem;
      padding-bottom: calc(0.25rem + env(safe-area-inset-bottom));
      border-top: 1px solid var(--border-hairline);
      background: var(--surface);
    }

    .modal-actions .schedule-form,
    .modal-actions .schedule-form.align-left {
      inset: auto 0 calc(100% + 0.35rem);
      max-width: calc(100% - 1rem);
      margin-inline: auto;
    }

    .modal-actions .btn {
      width: auto;
      height: 2rem;
      padding-inline: 0.65rem;
      font-size: var(--fs-sm);
    }

    .modal-actions :global(svg) {
      display: none;
    }

    .modal-actions span {
      position: static;
      width: auto;
      height: auto;
      clip-path: none;
    }

    .email-container.email-panel {
      padding-bottom: calc(4rem + env(safe-area-inset-bottom));
    }
  }

  .email-panel {
    width: 100%;
    background: var(--bg-color) url("/newsprint-texture.svg") repeat;
    color: var(--ink);
    overflow: auto;
    overscroll-behavior: contain;
  }

  @media (prefers-reduced-motion: no-preference) {
    .email-panel {
      animation:
        email-rise-in 235ms cubic-bezier(0.22, 1, 0.36, 1),
        fade-in 170ms ease-in-out;
    }
  }

  @keyframes email-rise-in {
    from {
      transform: translateY(min(10dvh, 4rem));
    }
    to {
      transform: translateY(0);
    }
  }

  @keyframes fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .email-container {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  nav {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.9rem;
  }

  .back {
    margin-right: auto;
    border: 0;
    background: none;
    padding: 0;
    cursor: pointer;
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

  .actions {
    display: flex;
    gap: 0.5rem;
  }

  .actions .btn {
    padding: 0.42rem 0.85rem;
    font-size: 0.86rem;
  }

  .schedule-form {
    margin-bottom: 1.5rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface-subtle);
    padding: 1rem 1.15rem;
  }

  .schedule-form h2 {
    margin: 0 0 0.75rem;
    font-size: 1rem;
  }

  .email-panel,
  .modal-actions .schedule-form {
    border: 1px solid light-dark(#2b2b2b, #8a8a94);
    border-radius: 1px;
  }

  .schedule-fields {
    display: grid;
    gap: 0.75rem;
  }

  .schedule-fields label {
    display: grid;
    gap: 0.25rem;
    font-size: var(--fs-sm);
  }

  .schedule-fields input {
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.5rem 0.75rem;
    font-size: 0.9rem;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;
  }

  .schedule-fields input:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-ring);
  }

  .schedule-fields button {
    cursor: pointer;
    border: 1px solid var(--ink);
    border-radius: var(--br-sm);
    background: var(--ink);
    padding: 0.5rem 1rem;
    color: var(--surface);
    font-weight: 600;
    font-size: 0.9rem;
    white-space: nowrap;
    transition: background-color 150ms ease;

    &:hover:not(:disabled) {
      background: #2e2e2e;
      color: #ffffff;
    }
  }

  .schedule-fields button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .scheduled-info {
    margin: 0.6rem 0 0;
    color: var(--ink-muted);
    font-size: 0.85rem;
  }

  .error {
    padding: 2rem;
    text-align: center;
  }

  .page-title h1 {
    margin: 0 0 1.25rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    line-height: 1.2;
    letter-spacing: -0.025em;
  }

  .email-panel .page-title {
    border-bottom: 4px double var(--ink);
  }

  .email-panel .page-title h1 {
    margin-bottom: 0.4rem;
  }

  .email-panel article {
    border: 0;
    border-radius: 0;
  }

  article {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    overflow: hidden;
  }

  article header {
    border-bottom: 1px solid var(--border-hairline);
    background-color: var(--surface-subtle);
    padding: 1.15rem 1.35rem;
  }

  .meta {
    color: var(--ink-muted);
    font-size: var(--fs-sm);
    line-height: 1.65;
  }

  .meta strong {
    display: inline-block;
    width: 3.25rem;
    color: var(--ink-subtle);
    font-weight: 600;
  }

  .byline {
    display: grid;
    gap: 0.6rem;
    margin-bottom: 1.25rem;
    overflow-wrap: anywhere;
  }

  .source-label {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    gap: 0.45rem;
  }

  .source-avatar :global(.avatar-frame) {
    width: 100%;
    height: 100%;
  }

  .source-avatar {
    display: grid;
    flex: none;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 50%;
    background-color: var(--source-color);
    font-weight: 700;

    &:has(:global(img)) {
      border-radius: 0;
      background-color: transparent;
    }
  }

  .sender-link {
    color: var(--ink);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.55rem;
  }

  .byline .tags {
    margin-top: 0.25rem;
  }

  .body {
    margin: auto;
    padding: 1.25rem;
    max-width: 640px;
  }

  .body pre {
    margin: 0;
    white-space: pre-wrap;
    word-wrap: break-word;
    color: var(--ink);
    font-size: 0.94rem;
    line-height: 1.65;
    font-family: inherit;
  }
</style>
