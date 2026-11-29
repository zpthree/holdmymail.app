<script lang="ts">
  import { auth } from "$lib/stores/auth";
  import { preloadData, pushState, goto } from "$app/navigation";
  import { page } from "$app/state";
  import type { Digest } from "$lib/api";
  import { getCachedEmail, prefetchEmail } from "$lib/stores/emailCache";
  import SEO from "$lib/components/SEO.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import EmailFrame from "$lib/components/EmailFrame.svelte";
  import InboxUID from "../../inbox/[uid]/+page.svelte";

  let {
    data,
  }: {
    data: { digest: Digest | null };
  } = $props();

  let digest = $derived<Digest | null>(data.digest);
  const uid = $derived(page.params.uid);
  let uid_open = $state(false);

  const OBJECT_ID_PATH_RE = /^\/inbox\/([a-f0-9]{24})$/i;

  function extractInboxEmailId(anchor: HTMLAnchorElement): string | null {
    if (anchor.origin !== window.location.origin) return null;
    const match = anchor.pathname.match(OBJECT_ID_PATH_RE);
    return match ? match[1] : null;
  }

  function handleDigestLinkHover(anchor: HTMLAnchorElement) {
    const token = $auth.token;
    if (!token) return;
    const emailId = extractInboxEmailId(anchor);
    if (emailId) {
      prefetchEmail(emailId, token);
    }
  }

  async function handleDigestLinkClick(
    anchor: HTMLAnchorElement,
    clickEvent: MouseEvent,
  ) {
    if (anchor.origin !== window.location.origin) {
      clickEvent.preventDefault();
      window.open(anchor.href, "_blank", "noopener,noreferrer");
      return;
    }

    clickEvent.preventDefault();

    const { href } = anchor;
    const emailId = extractInboxEmailId(anchor);
    const token = $auth.token;

    if (emailId && token) {
      try {
        const email = await getCachedEmail(emailId, token);
        pushState(href, {
          selected: { email, from: page.url.pathname },
        });
        uid_open = true;
        return;
      } catch {
        // Fall through to full navigation if direct fetch fails
      }
    }

    const result = await preloadData(href);
    if (result.type === "loaded" && result.status === 200) {
      pushState(href, {
        selected: result.data as App.PageState["selected"],
      });
      uid_open = true;
    } else {
      goto(href);
    }
  }
</script>

<Modal bind:isOpen={uid_open} close={() => history.back()}>
  {#if page.state.selected}
    <!-- pass page data to the +page.svelte component,
		     just like SvelteKit would on navigation -->
    <div class="shallow">
      <InboxUID data={page.state.selected} shallow={true} />
    </div>
  {/if}
</Modal>

<SEO
  path={`/digests/${uid}`}
  data={{
    meta_title: digest?.subject || "Digest",
    meta_description: "View your email digest",
  }}
/>

<div class="digest-container">
  <nav class="digest-nav">
    <a href="/digests" class="back">← Back to Digests</a>
  </nav>

  {#if digest?.htmlBody}
    <article>
      <div class="body">
        <EmailFrame
          html={digest.htmlBody}
          title="Digest content"
          onLinkClick={handleDigestLinkClick}
          onLinkHover={handleDigestLinkHover}
        />
      </div>
    </article>
  {:else}
    <div class="error">Digest not found</div>
  {/if}
</div>

<style>
  .digest-container {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  .digest-nav {
    display: flex;
    align-items: center;
    margin-bottom: 1.25rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.9rem;
  }

  .back {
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

  article {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    overflow: hidden;
  }

  .body {
    padding: 0;
  }

  .error {
    padding: 2.5rem;
    text-align: center;
  }

  :global(#modal-children > div) {
    position: relative;
    margin: auto;
    width: 100vw;
    max-width: 48rem;
    height: 100%;
    overflow: auto;
    overscroll-behavior-y: contain;
  }
</style>
