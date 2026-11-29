<script lang="ts">
  import { applyAction, enhance } from "$app/forms";
  import SEO from "$lib/components/SEO.svelte";

  let email = $state("");
  let loading = $state(false);
  let { form } = $props();

  $effect(() => {
    if (form?.email) email = form.email;
  });
</script>

<SEO
  path="/auth/forgot-password"
  data={{
    meta_title: "Forgot Password",
    meta_description: "Reset your Hold My Mail account password.",
  }}
/>

<h1>Forgot Password</h1>

{#if form?.submitted}
  <p class="success">
    If an account exists with that email, you'll receive a password reset link.
  </p>
  <a href="/auth/login" class="back">Back to login</a>
{:else}
  <form
    method="POST"
    use:enhance={() => {
      loading = true;
      return async ({ result }) => {
        await applyAction(result);
        loading = false;
      };
    }}
  >
    {#if form?.error}
      <p class="error">{form.error}</p>
    {/if}
    <label>
      Email
      <input type="email" name="email" bind:value={email} required />
    </label>

    <button type="submit" disabled={loading} class="btn btn-accent">
      {loading ? "Sending..." : "Send Reset Link"}
    </button>
  </form>

  <p class="links">
    <a href="/auth/login">Back to login</a>
  </p>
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

  .links {
    margin: 1.25rem 0 0;
    font-size: var(--fs-sm);
    text-align: center;
  }

  .back {
    display: block;
    margin-top: 1rem;
    font-weight: 600;
    font-size: var(--fs-sm);
    text-align: center;
  }
</style>
