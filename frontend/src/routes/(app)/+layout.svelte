<script lang="ts">
  import { auth } from "$lib/stores/auth";
  import { onNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import Header from "$lib/components/Header.svelte";
  import Footer from "$lib/components/Footer.svelte";
  import MobileMenu from "$lib/components/MobileMenu.svelte";
  import SearchModal from "$lib/components/SearchModal.svelte";
  import {
    finishDigestTransition,
    startDigestTransition,
    type DigestTransitionDirection,
  } from "$lib/stores/digestTransition";
  import {
    finishEmailTransition,
    startEmailTransition,
    type EmailTransitionDirection,
  } from "$lib/stores/emailTransition";
  import { subscribeToUnread, unsubscribeFromUnread } from "$lib/stores/inbox";
  import { flushSync, onDestroy } from "svelte";

  const DIGEST_LIST_ROUTE = "/(app)/digests";
  const DIGEST_DETAIL_ROUTE = "/(app)/digests/[uid]";
  const INBOX_LIST_ROUTE = "/(app)/inbox";
  const EMAIL_DETAIL_ROUTE = "/(app)/inbox/[uid]";

  let { children, data } = $props();

  let isMobileMenuOpen = $state(false);
  let isSearchOpen = $state(false);
  const isHomepage = $derived(page.url.pathname === "/");
  const isInboxPreviewPage = $derived(
    page.url.pathname === "/inbox/decluttering-your-inbox" ||
      page.url.pathname === "/inbox/hold-my-link" ||
      page.url.pathname === "/inbox/screenshots-from-the-app",
  );
  const isPublicFeed = $derived(page.url.pathname.startsWith("/feed/"));
  const isPublicPage = $derived(
    isHomepage || isInboxPreviewPage || isPublicFeed || page.url.pathname.startsWith("/shared/"),
  );
  const hasAuthToken = $derived(Boolean($auth.token || data.token));
  const activeUserId = $derived($auth.user?.id || data.user?.id || null);
  const hasSubscriptionAccess = $derived(
    Boolean(
      $auth.user?.subscription?.hasAccess ?? data.user?.subscription?.hasAccess,
    ),
  );

  // Poll unread inbox count only when the user has an active subscription
  $effect(() => {
    const userId = activeUserId;
    if (userId && hasSubscriptionAccess) {
      subscribeToUnread(userId);
    } else {
      unsubscribeFromUnread();
    }
  });

  onNavigate((navigation) => {
    if (
      typeof document === "undefined" ||
      typeof document.startViewTransition !== "function"
    ) {
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const fromId = navigation.from?.route.id;
    const toId = navigation.to?.route.id;

    let digestId: string | null = null;
    let digestDirection: DigestTransitionDirection | null = null;
    let emailId: string | null = null;
    let emailDirection: EmailTransitionDirection | null = null;

    if (fromId === DIGEST_LIST_ROUTE && toId === DIGEST_DETAIL_ROUTE) {
      digestId = navigation.to?.params?.uid ?? null;
      digestDirection = "open";
    } else if (fromId === DIGEST_DETAIL_ROUTE && toId === DIGEST_LIST_ROUTE) {
      digestId = navigation.from?.params?.uid ?? null;
      digestDirection = "close";
    } else if (fromId === INBOX_LIST_ROUTE && toId === EMAIL_DETAIL_ROUTE) {
      emailId = navigation.to?.params?.uid ?? null;
      emailDirection = "open";
    } else if (fromId === EMAIL_DETAIL_ROUTE && toId === INBOX_LIST_ROUTE) {
      emailId = navigation.from?.params?.uid ?? null;
      emailDirection = "close";
    }

    if ((!digestId || !digestDirection) && (!emailId || !emailDirection)) return;

    const finish =
      digestId && digestDirection
        ? (() => {
            const seq = startDigestTransition(digestId, digestDirection);
            return () => finishDigestTransition(seq);
          })()
        : (() => {
            const seq = startEmailTransition(emailId!, emailDirection!);
            return () => finishEmailTransition(seq);
          })();
    flushSync();

    return new Promise<void>((resolve) => {
      try {
        const transition = document.startViewTransition(async () => {
          resolve();
          await navigation.complete;
        });

        transition.finished
          .catch(() => {})
          .finally(() => {
            finish();
          });
      } catch {
        finish();
        resolve();
      }
    });
  });

  onDestroy(() => {
    unsubscribeFromUnread();
  });
</script>

{#if !isHomepage}
  <Header bind:isMobileMenuOpen bind:isSearchOpen gravatarUrl={data.gravatarUrl} />
  <MobileMenu bind:isMobileMenuOpen />
  <SearchModal bind:isOpen={isSearchOpen} />
{/if}

{#if $auth.loading && !hasAuthToken && !isPublicPage}
  <div class="loading">Loading...</div>
{:else if hasAuthToken || isPublicPage}
  <main id="app" class:homepage={isHomepage}>{@render children()}</main>
  <Footer />
{/if}

<style>
  .loading {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100vh;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
  }
</style>
