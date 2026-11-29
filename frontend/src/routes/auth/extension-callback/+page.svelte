<script lang="ts">
  import { authApi } from "$lib/api";
  import { browser } from "$app/environment";
  import {
    AUTH_TOKEN_COOKIE,
    AUTH_USER_ID_COOKIE,
    readCookie,
  } from "$lib/auth-cookies";
  import { onMount } from "svelte";
  import SEO from "$lib/components/SEO.svelte";

  let email = $state("");
  let password = $state("");
  let error = $state("");
  let loading = $state(false);
  let success = $state(false);

  // If already logged in, mint a separate token for the extension
  onMount(async () => {
    if (!browser) return;
    if (new URLSearchParams(location.hash.slice(1)).has("hmm_token")) {
      success = true;
      return;
    }

    const token = readCookie(AUTH_TOKEN_COOKIE);
    const userId = readCookie(AUTH_USER_ID_COOKIE);

    if (token && userId) {
      try {
        // Create an independent token so the extension and web app don't share one
        const { token: extToken, userId: extUserId } =
          await authApi.mintToken(token);
        completeAuth(extToken, extUserId);
      } catch {
        // Token invalid — fall through to login form
      }
    }
  });

  function completeAuth(token: string, userId: string) {
    success = true;
    // Put the token in the URL — the extension's background worker detects this
    const url = new URL(window.location.href);
    if (url.searchParams.has("state")) {
      url.hash = new URLSearchParams({ hmm_token: token, hmm_user: userId }).toString();
      window.location.replace(url.href);
      return;
    }
    // Installed versions through 1.0.11 read the original query callback.
    url.searchParams.set("hmm_token", token);
    url.searchParams.set("hmm_user", userId);
    // Use assign so the browser actually navigates (triggers chrome.tabs.onUpdated)
    window.location.assign(url.toString());
  }

  async function handleSubmit(e: Event) {
    e.preventDefault();
    error = "";
    loading = true;

    try {
      const { token, userId } = await authApi.login(email, password);
      completeAuth(token, userId);
    } catch (err) {
      error = err instanceof Error ? err.message : "Login failed";
    } finally {
      loading = false;
    }
  }
</script>

<SEO
  path="/auth/extension-callback"
  data={{
    meta_title: "Connect Extension",
    meta_description:
      "Connect the Hold My Mail Chrome extension to your account.",
  }}
/>

<h1>Connect Extension</h1>

{#if success}
  <p class="info">Connected! This tab will close automatically…</p>
{:else}
  <p class="info">
    Sign in to connect the Hold My Mail Chrome extension to your account.
  </p>

  <form onsubmit={handleSubmit}>
    {#if error}
      <p class="error">{error}</p>
    {/if}

    <label>
      Email
      <input type="email" bind:value={email} required />
    </label>

    <label>
      Password
      <input type="password" bind:value={password} required />
    </label>

    <button type="submit" disabled={loading} class="btn btn-accent">
      {loading ? "Connecting..." : "Connect"}
    </button>
  </form>
{/if}

<style>
  h1 {
    margin: 0 0 0.5rem;
    font-weight: 700;
    font-size: 1.55rem;
    letter-spacing: -0.025em;
  }

  .info {
    margin: 0 0 1.25rem;
    color: var(--ink-muted);
    font-size: 0.94rem;
    line-height: 1.55;
  }

  form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    color: var(--ink);
    font-weight: 600;
    font-size: 0.88rem;
  }

  input {
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.72rem 0.85rem;
    color: var(--ink);
    font-weight: 400;
    font-size: 0.96rem;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;

    &:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-ring);
    }
  }

  .btn {
    width: 100%;
    padding: 0.78rem 1.25rem;
    font-weight: 700;
    font-size: 0.96rem;
  }
</style>
