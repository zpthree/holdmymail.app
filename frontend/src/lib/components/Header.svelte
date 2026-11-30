<script lang="ts">
  import { page } from "$app/state";
  import Logo from "$lib/components/StampLogo.svelte";
  import User from "$lib/components/User.svelte";
  import { auth } from "$lib/stores/auth";
  import { unreadCount } from "$lib/stores/inbox";

  let {
    isMobileMenuOpen = $bindable(false),
    gravatarUrl = null,
  }: {
    isMobileMenuOpen?: boolean;
    gravatarUrl?: string | null;
  } = $props();

  // Gravatar returns 404 when the user has no avatar
  let avatarFailed = $state(false);
  $effect(() => {
    gravatarUrl;
    avatarFailed = false;
  });

  const topLevel = $derived("/" + page.url.pathname.split("/")[1]);
  const fromParam = $derived(page.url.searchParams.get("from"));
  const activeTab = $derived(
    fromParam ? "/" + fromParam.split("/")[1] : topLevel,
  );
  // Avoid auth-state flicker during hydration by preferring server data fallback.
  const username = $derived(
    $auth.user?.username ?? page.data.user?.username ?? null,
  );
  const isAdmin = $derived(
    Boolean($auth.user?.isAdmin ?? page.data.user?.isAdmin),
  );
  const hasAccess = $derived(
    Boolean(
      $auth.user?.subscription?.hasAccess ??
        page.data.user?.subscription?.hasAccess,
    ),
  );
</script>

<header class="masthead">
  <nav class="masthead-inner" aria-label="Primary">
    <div class="header-left">
      <a
        id="header-logo"
        href={username ? (hasAccess ? "/digests" : "/billing") : "/"}
        aria-label="Hold My Mail home"
      >
        <Logo />
        <span class="brand-name">Hold My Mail</span>
      </a>
    </div>

    {#if username}
      <ul class="nav-links">
        {#if hasAccess}
          <li>
            <a href="/digests" class:selected={activeTab === "/digests"}
              >Digests</a
            >
          </li>
          <li>
            <a href="/sources" class:selected={activeTab === "/sources"}
              >Sources</a
            >
          </li>
          <li>
            <a href="/links" class:selected={activeTab === "/links"}>Links</a>
          </li>
          {#if isAdmin}
            <li>
              <a href="/admin" class:selected={activeTab === "/admin"}>Admin</a>
            </li>
          {/if}
        {:else}
          <li>
            <a href="/billing" class:selected={activeTab === "/billing"}
              >Subscription</a
            >
          </li>
        {/if}
      </ul>
    {/if}

    <div class="header-right" data-logged-in={!!username}>
      {#if username}
        {#if hasAccess}
          <a
            href="/inbox"
            class="inbox"
            class:selected={activeTab === "/inbox"}
            title="Inbox"
          >
            <span class="hidden-visually">Inbox</span>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke-width="1.65"
              stroke="currentColor"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M2.25 13.5h3.86a2.25 2.25 0 0 1 2.012 1.244l.256.512a2.25 2.25 0 0 0 2.013 1.244h3.218a2.25 2.25 0 0 0 2.013-1.244l.256-.512a2.25 2.25 0 0 1 2.013-1.244h3.859m-19.5.338V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18v-4.162c0-.224-.034-.447-.1-.661L19.24 5.338a2.25 2.25 0 0 0-2.15-1.588H6.911a2.25 2.25 0 0 0-2.15 1.588L2.35 13.177a2.25 2.25 0 0 0-.1.661Z"
              />
            </svg>
            {#if $unreadCount > 0}
              <span class="badge"
                >{$unreadCount > 99 ? "99+" : $unreadCount}</span
              >
            {/if}
          </a>
        {/if}

        <a
          class="avatar"
          class:selected={activeTab === "/user"}
          href="/user/{username}"
          title="Account settings"
        >
          {#if gravatarUrl && !avatarFailed}
            <img
              src={gravatarUrl}
              alt="{username}'s avatar"
              onerror={() => (avatarFailed = true)}
            />
          {:else}
            <User />
          {/if}
        </a>
        <button
          type="button"
          class="btn btn-white btn-mobile-menu"
          onclick={() => (isMobileMenuOpen = !isMobileMenuOpen)}
        >
          <span>Menu</span>
        </button>
      {:else}
        <a href="/auth/login" class="signin-link">Sign in</a>
        <a href="/auth/register" class="btn btn-accent masthead-cta"
          >Get started</a
        >
      {/if}
    </div>
  </nav>
</header>

<style>
  .masthead {
    position: sticky;
    top: 0;
    z-index: 20;
    border-bottom: 1px solid light-dark(var(--border-hairline), transparent);
    background: light-dark(rgb(255 255 255 / 80%), rgba(32, 32, 32, 0.94));
    backdrop-filter: blur(8px);
  }

  .masthead-inner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1.5rem;
    margin: 0 auto;
    padding: 0.85rem clamp(1.25rem, 4vw, 2.5rem);
    max-width: var(--shell-width);
  }

  .header-left {
    display: flex;
    align-items: center;
  }

  #header-logo {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: light-dark(var(--ink), #fff);
    text-decoration: none;

    &:hover {
      color: light-dark(var(--ink), #fff);
    }

    :global(svg) {
      width: auto;
      height: 2rem;
      color: currentColor;
    }
  }

  .brand-name {
    font-size: 1.125rem;
    font-weight: 700;
    white-space: nowrap;

    @media screen and (width <= 768px) {
      display: none;
    }
  }

  .nav-links {
    display: none;
    margin: 0;
    padding: 0;
    list-style: none;

    @media screen and (width > 768px) {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
  }

  .nav-links a {
    display: block;
    transition:
      background-color 150ms ease,
      color 150ms ease;
    border-radius: var(--br-sm);
    padding: 0.42rem 0.8rem;
    color: light-dark(var(--ink-muted), #ddd);
    font-weight: 500;
    font-size: 0.94rem;
    text-decoration-line: none;

    &.selected {
      background-color: light-dark(var(--border-hairline), #555);
      color: light-dark(var(--ink), #fff);
      font-weight: 600;
    }

    &:hover {
      text-decoration-line: underline;
      background-color: light-dark(var(--surface-subtle), #444);
      color: light-dark(var(--ink), #fff);
    }
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 0.5rem;

    &[data-logged-in="false"] {
      gap: clamp(0.9rem, 2.2vw, 1.5rem);
    }
  }

  .signin-link {
    color: light-dark(var(--ink-muted), #ddd);
    font-size: 0.94rem;
    text-decoration-line: none;

    &:hover {
      text-decoration-line: underline;
      color: light-dark(var(--ink), #fff);
    }
  }

  .masthead-cta {
    padding: 0.45rem 1rem;
    font-weight: 700;
    font-size: 0.94rem;
  }

  .inbox {
    display: inline-flex;
    position: relative;
    justify-content: center;
    align-items: center;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease;
    border: 1px solid transparent;
    border-radius: var(--br-sm);
    width: 2.25rem;
    height: 2.25rem;
    color: light-dark(var(--ink-muted), #ddd);
    text-decoration: none;

    &:hover {
      border-color: var(--border-hairline);
      background-color: light-dark(var(--surface-subtle), #444);
      color: light-dark(var(--ink), #fff);
    }

    &.selected {
      border-color: oklch(from var(--accent) l c h / 0.2);
      background-color: light-dark(var(--border-hairline), #555);
      color: light-dark(var(--ink), #fff);
    }

    svg {
      width: 1.25rem;
      height: 1.25rem;
    }
  }

  .badge {
    display: flex;
    position: absolute;
    top: -0.25rem;
    right: -0.25rem;
    justify-content: center;
    align-items: center;
    border: 2px solid var(--surface);
    border-radius: var(--br-full);
    background-color: var(--accent-fill);
    padding: 0 0.3rem;
    min-width: 1.15rem;
    height: 1.15rem;
    pointer-events: none;
    color: var(--on-accent);
    font-weight: 700;
    font-size: 0.62rem;
    line-height: 1;
  }

  .avatar {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    transition: border-color 150ms ease;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background-color: var(--surface-subtle);
    width: 2.25rem;
    height: 2.25rem;
    overflow: hidden;
    color: var(--ink-muted);

    &:hover {
      border-color: var(--border-strong);
      color: var(--ink);
    }

    &.selected {
      border-color: var(--accent);
    }

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    :global(svg) {
      width: 1.2rem;
      height: 1.2rem;
      color: currentColor;
    }
  }

  .btn-mobile-menu {
    padding: 0.42rem 0.8rem;
    font-size: 0.88rem;

    @media screen and (width > 768px) {
      display: none;
    }
  }
</style>
