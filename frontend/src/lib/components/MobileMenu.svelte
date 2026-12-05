<script lang="ts">
  import { page, navigating } from "$app/state";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import Modal from "$lib/components/Modal.svelte";
  import { getNavLinks } from "$lib/routes";
  import { auth } from "$lib/stores/auth";

  let { isMobileMenuOpen = $bindable(false) }: { isMobileMenuOpen?: boolean } =
    $props();
  const currentUser = $derived($auth.user ?? page.data.user);
  const isAdmin = $derived(Boolean(currentUser?.isAdmin));
  const hasAccess = $derived(Boolean(currentUser?.subscription?.hasAccess));
  const navLinks = $derived(
    getNavLinks({ hasAccess, isAdmin, includeSecondary: true }),
  );

  $effect(() => {
    if (navigating.to) isMobileMenuOpen = false;
  });
</script>

<Modal bind:isOpen={isMobileMenuOpen} transition={{ y: 40, duration: 150 }}>
  <div
    id="mobile-nav-wrapper"
    class:homepage-mobile-nav={page.url.pathname === "/"}
  >
    <div class="mobile-nav-header">
      <span class="mobile-nav-title">Navigation</span>
      <button
        type="button"
        class="close-btn"
        onclick={() => (isMobileMenuOpen = false)}
        aria-label="Close mobile menu"
      >
        <HeroIcon name="x-mark" size={20} strokeWidth={2} />
      </button>
    </div>

    <nav aria-label="Mobile navigation">
      <ul>
        {#each navLinks as link (link.href)}
          <li>
            <a
              class:active={page.url.pathname.startsWith(link.href)}
              href={link.href}>{link.label}</a
            >
          </li>
        {/each}
      </ul>
    </nav>
  </div>
</Modal>

<style>
  #mobile-nav-wrapper {
    position: relative;
    z-index: 10;
    background-color: var(--surface);
    width: 100vw;
    height: 100dvh;
  }

  .mobile-nav-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid var(--border-hairline);
    padding: 0.9rem 1.25rem;
  }

  .mobile-nav-title {
    color: var(--ink-subtle);
    font-weight: 600;
    font-size: var(--fs-sm);
  }

  .close-btn {
    display: grid;
    place-items: center;
    cursor: pointer;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-circle);
    background: var(--surface);
    padding: 0;
    width: 2.25rem;
    height: 2.25rem;
    color: var(--ink);

    &:hover {
      border-color: var(--ink);
      background: var(--surface-subtle);
    }
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    margin: 0;
    padding: 1.25rem;
    width: 100%;
    list-style: none;
  }

  a {
    display: block;
    transition:
      background-color 150ms ease,
      color 150ms ease;
    border-radius: var(--br-sm);
    padding: 0.75rem 1rem;
    color: var(--ink-muted);
    font-weight: 600;
    font-size: 1.15rem;
    text-decoration-line: none;

    &.active,
    &:hover {
      text-decoration-line: underline;
      color: var(--ink);
    }
  }
</style>
