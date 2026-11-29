<script lang="ts">
  import { auth } from "$lib/stores/auth";
  import { page } from "$app/state";
  import Header from "$lib/components/Header.svelte";
  import Footer from "$lib/components/Footer.svelte";
  import MobileMenu from "$lib/components/MobileMenu.svelte";
  import { subscribeToUnread, unsubscribeFromUnread } from "$lib/stores/inbox";
  import { onDestroy } from "svelte";

  let { children, data } = $props();

  let isMobileMenuOpen = $state(false);
  const isHomepage = $derived(page.url.pathname === "/");
  const isInboxPreviewPage = $derived(
    page.url.pathname === "/inbox/decluttering-your-inbox" ||
      page.url.pathname === "/inbox/hold-my-link" ||
      page.url.pathname === "/inbox/screenshots-from-the-app",
  );
  const isPublicFeed = $derived(page.url.pathname.startsWith("/feed/"));
  const isPublicPage = $derived(
    isHomepage || isInboxPreviewPage || isPublicFeed,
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

  onDestroy(() => {
    unsubscribeFromUnread();
  });
</script>

{#if !isHomepage}
  <Header bind:isMobileMenuOpen gravatarUrl={data.gravatarUrl} />
  <MobileMenu bind:isMobileMenuOpen />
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
