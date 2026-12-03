<script lang="ts">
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
    onBack,
  }: {
    data: { email: Email | null; from?: string | null };
    shallow?: boolean;
    onRead?: (id: string) => void;
    onBack?: () => void;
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

<div class="email-container">
  <nav>
    {#if onBack}
      <button type="button" class="back" onclick={onBack}>← {backLabel}</button>
    {:else if !shallow}
      <a href={backHref} class="back">← {backLabel}</a>
    {/if}

    {#if email}
      <div class="actions">
        <button
          class="btn btn-white"
          onclick={() => (showSchedule = !showSchedule)}
        >
          {showSchedule ? "Cancel" : "Schedule"}
        </button>
        <button
          onclick={handleDelete}
          disabled={deleting}
          class="btn btn-accent"
        >
          {deleting ? "Deleting..." : "Delete"}
        </button>
      </div>
    {/if}
  </nav>

  <header class="page-title">
    <h1>{email?.subject}</h1>
  </header>

  <div class="email-view">
    {#if showSchedule}
      <form class="schedule-form" onsubmit={handleSchedule}>
        <div class="schedule-fields">
          <input type="date" bind:value={scheduleDate} required />
          <input type="time" bind:value={scheduleTime} required />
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
    {/if}

    {#if error}
      <div class="error">{error}</div>
    {:else if email}
      <article>
        <header>
          <div class="meta">
            <div class="from">
              <strong>From:</strong>
              {#if email.senderId}
                <a href={`/sources/${email.senderId}`}
                  >{email.fromName} &lt;{email.fromEmail}&gt;</a
                >
              {:else}
                <span>{email.fromName} &lt;{email.fromEmail}&gt;</span>
              {/if}
            </div>
            <div class="to">
              <strong>To:</strong>
              {email.to}
            </div>
            <div class="date">
              <strong>Date:</strong>
              {formatDate(email.date)}
            </div>
            {#if email.tags && email.tags.length > 0}
              <div class="tags">
                {#each email.tags as tag (tag._id)}
                  <a href={tagFilterHref("/inbox", [tag.name])} class="tag"
                    ><TagHash /><span>{tagLabel(tag.name)}</span></a
                  >
                {/each}
              </div>
            {/if}
          </div>
        </header>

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

  .schedule-fields {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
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

  .meta .from a {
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
