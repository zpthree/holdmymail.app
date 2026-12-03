<script lang="ts">
  import { page } from "$app/state";
  import Logo from "$lib/components/StampLogo.svelte";
  import { auth } from "$lib/stores/auth";

  const username = $derived(
    $auth.user?.username ?? page.data.user?.username ?? null,
  );
  const hasAccess = $derived(
    Boolean(
      $auth.user?.subscription?.hasAccess ??
        page.data.user?.subscription?.hasAccess,
    ),
  );
  const homeHref = $derived(
    username ? (hasAccess ? "/digests" : "/billing") : "/",
  );
</script>

<footer class="site-footer">
  <div class="site-footer-inner">
    <div class="footer-attribution">
      <a class="footer-brand" href={homeHref} aria-label="Hold My Mail home">
        <Logo />
      </a>
      <span>Created by <a href="https://zachpatrick.com" rel="noopener noreferrer">Zach Patrick</a></span>
    </div>
    <nav class="footer-links" aria-label="Footer links">
      {#if !username}
        <a href="/auth/login">Sign in</a>
      {/if}
      <a
        href="https://chromewebstore.google.com/detail/hold-my-link/afnocnphhpklmalefkmocoofjpkmfdca?authuser=0&hl=en"
        target="_blank"
        rel="noopener noreferrer"
      >
        Chrome Extension
      </a>
      <a href="/privacy">Privacy Policy</a>
      <a href="/terms-and-conditions">Terms and Conditions</a>
    </nav>
  </div>
</footer>

<style>
  .site-footer {
    border-top: 1px solid var(--border-hairline);
    background: var(--surface);
    padding-block: 1.75rem;
  }

  .site-footer-inner {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 1.25rem;
    margin: 0 auto;
    padding-inline: clamp(1.25rem, 4vw, 2.5rem);
    max-width: var(--shell-width);
  }

  .footer-attribution {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.86rem;
  }

  .footer-brand {
    display: inline-flex;
    align-items: center;
    color: var(--ink-muted);
    text-decoration: none;
  }

  .footer-brand:hover {
    color: var(--ink);
  }

  .footer-brand :global(svg) {
    width: auto;
    height: 1.55rem;
    color: currentColor;
  }

  .footer-links {
    display: flex;
    flex-wrap: wrap;
    gap: 1.25rem;
    font-size: 0.86rem;
  }

  .footer-attribution span a,
  .footer-links a {
    color: var(--ink-muted);
    text-decoration: none;
  }

  .footer-attribution span a:hover,
  .footer-links a:hover {
    text-decoration-line: underline;
    text-decoration-style: wavy;
    text-decoration-color: var(--accent-fill);
    text-underline-offset: 2px;
  }

  .footer-attribution span a:hover {
    color: var(--accent-fill);
  }

  .footer-links a:hover {
    color: var(--ink);
  }
</style>
