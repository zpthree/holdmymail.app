<script lang="ts">
  import { page } from "$app/stores";
  import { authApi } from "$lib/api";
  import SEO from "$lib/components/SEO.svelte";

  let password = $state("");
  let error = $state("");
  let success = $state(false);
  let loading = $state(false);

  const token = $derived($page.url.searchParams.get("token"));

  async function handleSubmit(e: Event) {
    e.preventDefault();
    error = "";

    if (!token) {
      error = "Invalid reset link";
      return;
    }

    loading = true;

    try {
      await authApi.resetPassword(token, password);
      success = true;
    } catch (err) {
      error = err instanceof Error ? err.message : "Failed to reset password";
    } finally {
      loading = false;
    }
  }
</script>

<SEO
  path="/auth/reset-password"
  data={{
    meta_title: "Reset Password",
    meta_description: "Set a new password for your Hold My Mail account.",
  }}
/>

<h1>Reset Password</h1>

{#if success}
  <p class="success">Your password has been reset.</p>
  <a href="/auth/login" class="back">Login with new password</a>
{:else if !token}
  <p class="error">Invalid or expired reset link.</p>
  <a href="/auth/forgot-password" class="back">Request a new link</a>
{:else}
  <form onsubmit={handleSubmit}>
    {#if error}
      <p class="error">{error}</p>
    {/if}

    <label>
      New Password
      <input type="password" bind:value={password} required minlength="8" />
    </label>

    <button type="submit" disabled={loading} class="btn btn-accent">
      {loading ? "Resetting..." : "Reset Password"}
    </button>
  </form>
{/if}

<style>
  h1 {
    margin: 0 0 1.25rem;
    font-weight: 700;
    font-size: 1.55rem;
    letter-spacing: -0.025em;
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

  .back {
    display: block;
    margin-top: 1rem;
    font-weight: 600;
    font-size: var(--fs-sm);
    text-align: center;
  }
</style>
