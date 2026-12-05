<script lang="ts">
  import { authApi } from "$lib/api";
  import { page } from "$app/state";
  import { onMount } from "svelte";
  import SEO from "$lib/components/SEO.svelte";

  let email = $state("");
  let password = $state("");
  let error = $state("");
  let loading = $state(false);
  let validState = $derived(Boolean(page.url.searchParams.get("state")?.trim()));
  let success = $state(false);

  onMount(() => {
    success = validState && new URLSearchParams(location.hash.slice(1)).has("hmm_token");
  });

  function completeAuth(token: string, userId: string) {
    success = true;
    // Put the token in the URL fragment — the extension's background worker detects this
    const url = new URL(window.location.href);
    url.hash = new URLSearchParams({ hmm_token: token, hmm_user: userId }).toString();
    window.location.replace(url.href);
  }

  async function handleSubmit(e: Event) {
    e.preventDefault();
    if (!validState || loading) return;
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
{:else if !validState}
  <p class="info">Start sign-in from the Hold My Link extension.</p>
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
    margin-bottom: 0.5rem;
  }

  .info {
    margin: 0 0 1.25rem;
    color: var(--ink-muted);
    font-size: 0.94rem;
    line-height: 1.55;
  }
</style>
