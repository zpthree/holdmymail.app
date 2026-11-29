<script lang="ts">
  import { page } from "$app/stores";
  import { authApi } from "$lib/api";
  import { onMount } from "svelte";
  import SEO from "$lib/components/SEO.svelte";

  let verifying = $state(true);
  let success = $state(false);
  let error = $state("");

  const token = $derived($page.url.searchParams.get("token"));

  onMount(async () => {
    if (!token) {
      error = "Invalid verification link";
      verifying = false;
      return;
    }

    try {
      await authApi.verifyEmail(token);
      success = true;
    } catch (err) {
      error = err instanceof Error ? err.message : "Verification failed";
    } finally {
      verifying = false;
    }
  });
</script>

<SEO
  path="/auth/verify-email"
  data={{
    meta_title: "Verify Email",
    meta_description: "Verify your Hold My Mail email address.",
  }}
/>

<h1>Verify Email</h1>

{#if verifying}
  <p>Verifying your email...</p>
{:else if success}
  <p class="success">Your email has been verified! You can now log in.</p>
  <a href="/auth/login" class="btn btn-black">Continue to login</a>
{:else}
  <p class="error">{error}</p>
  <a href="/auth/login" class="back">Back to login</a>
{/if}

<style>
  h1 {
    margin: 0 0 1.25rem;
    font-weight: 700;
    font-size: 1.55rem;
    letter-spacing: -0.025em;
    text-align: center;
  }

  p {
    color: var(--ink-muted);
    font-size: 0.94rem;
    text-align: center;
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
    color: var(--accent);
    font-weight: 600;
    font-size: var(--fs-sm);
    text-align: center;
  }
</style>
