<script lang="ts">
  import EmailDialog from "$lib/components/EmailDialog.svelte";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import SourceAvatar from "$lib/components/SourceAvatar.svelte";
  import { auth } from "$lib/stores/auth";
  import { activeEmailTransitionId } from "$lib/stores/emailTransition";
  import { prefetchEmail, updateCachedEmail } from "$lib/stores/emailCache";
  import { refreshUnread } from "$lib/stores/inbox";
  import { senderApi, type Sender, type EmailSummary } from "$lib/api";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import SEO from "$lib/components/SEO.svelte";
  import TagHash from "$lib/components/TagHash.svelte";
  import { contrastInk } from "$lib/contrastInk";
  import { tagFilterHref, tagLabel } from "$lib/tagFilter";

  let { data } = $props();
  let sender = $derived<Sender | null>(data.sender);
  let emails = $derived<EmailSummary[]>(data.emails);
  let error = $state("");
  let errors = $state<Record<string, string>>({});
  let deleting = $state(false);
  let emailDialog: EmailDialog | undefined = $state();

  const uid = $derived(page.params.uid);

  function emailHref(emailId: string) {
    return `/inbox/${encodeURIComponent(emailId)}?from=${encodeURIComponent(`/sources/${uid}`)}`;
  }

  function recordRead(id: string, read: boolean) {
    updateCachedEmail(id, { read });
    void refreshUnread();
  }

  async function handleDelete() {
    if (!$auth.token || !uid || !confirm("Remove this source?")) return;

    deleting = true;
    try {
      await senderApi.delete(uid, $auth.token);
      goto("/sources");
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to delete source";
      deleting = false;
    }
  }

  function formatDate(dateStr: string) {
    const date = new Date(dateStr);
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }
</script>

{#if !page.state.selected}
  <SEO
    path={`/sources/${uid}`}
    data={{
      meta_title: sender?.name ? `${sender.name}` : "",
    }}
  />
{/if}

<EmailDialog
  bind:this={emailDialog}
  from={`/sources/${uid}`}
  enabled={Boolean(sender)}
  onRead={(id) => recordRead(id, true)}
  onError={(id, msg) => (errors[id] = msg)}
/>

<div class="source-detail">
  <nav>
    <a href="/sources" class="back"><HeroIcon name="arrow-left" /> Sources</a>
    {#if sender}
      <div class="actions">
        <a href="/sources/{uid}/edit" class="btn btn-white">Edit</a>
        <button
          onclick={handleDelete}
          disabled={deleting}
          class="btn btn-accent"
        >
          {deleting ? "Removing..." : "Remove"}
        </button>
      </div>
    {/if}
  </nav>

  {#if error}
    <div class="error">{error}</div>
  {:else if sender}
    {@const color = sender.color || "#0066cc"}
    <header>
      <div
        class="sender-avatar"
        style:--source-color={color}
        style:--fallback-ink={contrastInk(color)}
      >
        <SourceAvatar id={sender._id} label={sender.name} />
      </div>
      <div class="sender-header-info">
        <h1>{sender.name}</h1>
        <span class="sender-email">{sender.email}</span>
        {#if sender.tags.length > 0}
          <div class="sender-tags">
            {#each sender.tags as tag (tag._id)}
              <a href={tagFilterHref("/inbox", [tag.name])} class="tag"
                ><TagHash /><span>{tagLabel(tag.name)}</span></a
              >
            {/each}
          </div>
        {/if}
      </div>
    </header>

    <section class="mail-section">
      <h2>
        Mail from {sender.name}
      </h2>

      {#if emails.length === 0}
        <div class="empty">
          <p>No emails from this sender yet</p>
        </div>
      {:else}
        <ul class="emails">
          {#each emails as email (email._id)}
            <li>
              <a
                href={emailHref(email._id)}
                class="email-item"
                class:email-transitioning={$activeEmailTransitionId === email._id && !page.state.selected}
                aria-haspopup="dialog"
                onclick={(event) => emailDialog?.open(event, email._id)}
                onpointerenter={() =>
                  $auth.token && prefetchEmail(email._id, $auth.token)}
                onfocus={() =>
                  $auth.token && prefetchEmail(email._id, $auth.token)}
              >
                <div class="email-header">
                  <span class="subject">{email.subject || "(No subject)"}</span>
                  <span class="date">{formatDate(email.date)}</span>
                </div>
              </a>
              {#if errors[email._id]}
                <span class="row-error" role="alert">{errors[email._id]}</span>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {:else}
    <div class="error">Source not found</div>
  {/if}
</div>

<style>
  .source-detail {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  nav {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.9rem;
  }

  .back {
    color: var(--ink-muted);
    font-weight: 500;
    font-size: var(--fs-sm);
    text-decoration: none;
  }

  .back:hover {
    color: var(--ink);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .actions {
    display: flex;
    gap: 0.5rem;
  }

  .actions .btn {
    padding: 0.42rem 0.85rem;
    font-size: 0.86rem;
  }

  .empty {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface-subtle);
    padding: 2.5rem 1.5rem;
    color: var(--ink-muted);
    text-align: center;
  }

  .empty p {
    margin: 0;
  }

  .error {
    padding: 2rem;
    text-align: center;
  }

  header {
    display: flex;
    align-items: flex-start;
    gap: 1.15rem;
    margin-bottom: 2.25rem;
  }

  .sender-avatar :global(.avatar-frame) {
    width: 100%;
    height: 100%;
  }

  .sender-avatar {
    display: flex;
    flex-shrink: 0;
    justify-content: center;
    align-items: center;
    margin-top: 0.2rem;
    border-radius: 50%;
    --source-ink: var(--fallback-ink);
    background-color: var(--source-color);
    width: 52px;
    height: 52px;
    color: var(--source-ink);
    font-weight: 700;
    font-size: 1.35rem;

    @supports (color: contrast-color(white)) {
      --source-ink: contrast-color(var(--source-color));
    }

    &:has(:global(img)) {
      border-radius: 0;
      background-color: transparent;
    }
  }

  .sender-header-info {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .sender-header-info h1 {
    margin: 0;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
  }

  .sender-email {
    color: var(--ink-subtle);
    font-size: 0.9rem;
  }

  .sender-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.35rem;
  }

  .mail-section h2 {
    margin: 0 0 1rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.65rem;
    color: var(--ink);
    font-weight: 700;
    font-size: 1.05rem;
  }

  .emails {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .email-item {
    display: block;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease,
      transform 150ms ease;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    padding: 0.95rem 1.15rem;
    overflow: hidden;
    color: inherit;
    text-decoration: none;

    &:hover {
      transform: translateY(-1px);
      border-color: var(--accent);
      box-shadow: 0 12px 26px -20px rgba(0, 0, 0, 0.25);
    }
  }

  .email-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
  }

  .subject {
    color: var(--ink);
    font-weight: 600;
    font-size: 0.96rem;
  }

  .email-item.email-transitioning {
    view-transition-name: email-sheet;
  }

  .row-error {
    display: block;
    margin-top: 0.35rem;
    color: var(--accent);
    font-size: 0.78rem;
  }

  .date {
    flex-shrink: 0;
    color: var(--ink-subtle);
    font-size: 0.84rem;
  }
</style>
