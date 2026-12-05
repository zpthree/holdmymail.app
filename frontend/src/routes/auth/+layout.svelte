<script lang="ts">
  import { auth } from "$lib/stores/auth";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import Logo from "$lib/components/StampLogo.svelte";

  let { children, data } = $props();

  const SKIP_REDIRECT = ["/auth/logout", "/auth/extension-callback", "/auth/verify-email"];
  const hasAuthToken = $derived(Boolean($auth.token || data.token));

  // Redirect to home if already logged in (skip for logout & extension callback)
  $effect(() => {
    if (
      !$auth.loading &&
      hasAuthToken &&
      !SKIP_REDIRECT.includes(page.url.pathname)
    ) {
      goto("/");
    }
  });
</script>

<main id="auth">
  {#if hasAuthToken && !SKIP_REDIRECT.includes(page.url.pathname)}
    <div class="loading"></div>
  {:else}
    <div class="auth-layout">
      <div class="auth-shell">
        <a href="/" id="logo" aria-label="Hold My Mail home">
          <Logo />
        </a>
        <div class="auth-container">
          {@render children()}
        </div>
      </div>
    </div>
  {/if}
</main>

<style>
  .auth-layout {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    background: var(--surface-subtle);
    padding: clamp(2rem, 5vw, 3.5rem) 1.25rem;
    min-height: 100vh;
  }

  .auth-shell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.5rem;
    width: 100%;
    max-width: 440px;
  }

  #logo {
    display: inline-flex;
    align-items: center;
    color: var(--ink);
    text-decoration: none;

    &:hover {
      color: var(--accent);
    }

    :global(svg) {
      width: auto;
      height: 2.45rem;
      color: currentColor;
    }
  }

  .auth-container {
    border-radius: var(--br-lg);
    background-color: var(--surface);
    box-shadow: 0 18px 40px -28px rgba(0, 0, 0, 0.16);
    padding: clamp(1.5rem, 4vw, 2.25rem);
    width: 100%;
  }

  :where(.auth-container) :global(:where(h1)) {
    margin: 0 0 1.25rem;
    font-weight: 700;
    font-size: 1.55rem;
    letter-spacing: -0.025em;
  }

  :where(.auth-container) :global(:where(form)) {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  :where(.auth-container) :global(:where(label)) {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    color: var(--ink);
    font-weight: 600;
    font-size: 0.88rem;
  }

  :where(.auth-container) :global(:where(input:not([type="radio"]))) {
    padding: 0.72rem 0.85rem;
    font-weight: 400;
    font-size: 0.96rem;
  }

  .auth-container :global(:where(.btn)) {
    width: 100%;
    padding: 0.78rem 1.25rem;
    font-weight: 700;
    font-size: 0.96rem;
  }

  :where(.auth-container) :global(:where(.links)) {
    margin: 1.25rem 0 0;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
    text-align: center;
  }

  :where(.auth-container) :global(:where(.back)) {
    display: block;
    margin-top: 1rem;
    font-weight: 600;
    font-size: var(--fs-sm);
    text-align: center;
  }
</style>
