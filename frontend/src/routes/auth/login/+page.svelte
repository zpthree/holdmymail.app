<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import { applyAction, enhance } from "$app/forms";
  import { page } from "$app/state";
  import SEO from "$lib/components/SEO.svelte";

  let loading = $state(false);
  let { form } = $props();
  const next = $derived(form?.next || page.url.searchParams.get("next") || "");
</script>

<SEO
  path="/auth/login"
  data={{
    meta_title: "Login",
    meta_description: "Sign in to your Hold My Mail account.",
  }}
/>

<h1>Login</h1>

<form
  method="POST"
  action="?/login"
  use:enhance={() => {
    loading = true;
    return async ({ result }) => {
      await applyAction(result);
      loading = false;
    };
  }}
>
  {#if form?.error || form?.resent}
    <p class={form?.error ? "error" : ""}>
      {#if form?.error}
        {form.error}
      {/if}
      {#if form?.unverified && !form?.resent}
        <button
          type="submit"
          class="link-btn"
          formaction="?/resendVerification"
          formnovalidate
          >Resend verification email</button
        >
      {/if}
      {#if form?.resent}
        <span class="resent"><HeroIcon name="check" /> Verification email sent!</span>
      {/if}
    </p>
  {/if}

  <label>
    Email
    <input type="email" name="email" value={form?.email || ""} required />
  </label>

  <input type="hidden" name="next" value={next} />

  <label>
    Password
    <input type="password" name="password" required />
  </label>

  <button type="submit" disabled={loading} class="btn btn-accent">
    {loading ? "Logging in..." : "Login"}
  </button>
</form>

<a href="/auth/register" class="btn btn-white">Create an account</a>
<p class="links centered">
  <a href="/auth/forgot-password">Forgot password?</a>
</p>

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

  .link-btn {
    display: inline;
    cursor: pointer;
    border: none;
    background: none;
    padding: 0;
    color: var(--accent);
    font-weight: 600;
    font-size: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;

    &:hover {
      color: var(--ink);
    }
  }

  .btn-white {
    margin-top: 0.75rem;
  }

  .resent {
    display: block;
    margin-top: 0.5rem;
    color: var(--accent);
    font-size: var(--fs-sm);
  }

  .links {
    margin: 1.25rem 0 0;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
  }

  .links a {
    color: var(--ink-muted);
    text-decoration: none;

    &:hover {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }
</style>
