<script lang="ts">
  import { enhance } from "$app/forms";
  import { page } from "$app/state";
  import SEO from "$lib/components/SEO.svelte";

  let email = $state("");
  let username = $state("");
  let loading = $state(false);
  let { form } = $props();

  $effect(() => {
    const queryEmail = page.url.searchParams.get("email");
    const queryUsername = page.url.searchParams.get("username");
    if (form?.email) {
      email = form.email;
    } else if (queryEmail && !email) {
      email = queryEmail;
    }
    if (form?.username) {
      username = form.username;
    } else if (queryUsername && !username) {
      username = queryUsername;
    }
  });
</script>

<SEO
  path="/auth/register"
  data={{
    meta_title: "Create Account",
    meta_description:
      "Create a Hold My Mail account to manage your email inbox.",
  }}
/>

{#if form?.registered}
  <h1>Check your email</h1>
  <p class="success">
    We sent a verification link to <strong>{form?.email || email}</strong>.
    Click the link in the email to activate your account.
  </p>
  <p class="hint centered">Didn't get the email? Check your spam folder.</p>
  <form method="POST" use:enhance class="centered">
    <input type="hidden" name="email" value={form?.email || ""} />
    <button class="btn btn-black" formaction="?/resendVerification"
      >Resend verification email</button
    >
  </form>
  {#if form?.resent}
    <p class="success centered">✓ Verification email sent!</p>
  {/if}
  <p class="links">
    <a href="/auth/login">Back to login</a>
  </p>
{:else}
  <h1>Create Account</h1>

  <form
    method="POST"
    action="?/register"
    use:enhance={() => {
      loading = true;
      return async ({ update }) => {
        await update();
        loading = false;
      };
    }}
  >
    {#if form?.error}
      <p class="error">{form.error}</p>
    {/if}

    <label>
      Username
      <div class="username-bar">
        <input
          type="text"
          name="username"
          bind:value={username}
          placeholder="yourname"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          required
        />
        <span class="username-domain" aria-hidden="true"
          >@inbox.holdmymail.app</span
        >
      </div>
      <span class="hint"
        >This <u>cannot</u> be changed later. This will be your email address: {username ||
          "username"}@inbox.holdmymail.app.</span
      >
    </label>

    <label>
      Email
      <input type="email" name="email" bind:value={email} required />
    </label>

    <label>
      Password
      <input type="password" name="password" required minlength="8" />
    </label>

    <button type="submit" disabled={loading} class="btn btn-accent">
      {loading ? "Creating account..." : "Create Account"}
    </button>
  </form>

  <p class="links">
    Already have an account? <a href="/auth/login">Login</a>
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

  .username-bar {
    display: flex;
    align-items: stretch;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    overflow: hidden;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;

    &:focus-within {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-ring);
    }
  }

  .username-bar input {
    flex: 1;
    min-width: 0;
    border: none;
    box-shadow: none;
    padding-right: 0.35rem;

    &:focus {
      border: none;
      box-shadow: none;
    }
  }

  .username-domain {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    padding-right: 0.75rem;
    color: var(--ink-subtle);
    font-weight: 400;
    font-size: 0.84rem;
    white-space: nowrap;
    user-select: none;
  }

  .btn {
    width: 100%;
    padding: 0.78rem 1.25rem;
    font-weight: 700;
    font-size: 0.96rem;
  }

  .hint {
    color: var(--ink-subtle);
    font-weight: 400;
    font-size: 0.82rem;
    line-height: 1.45;
  }

  .centered {
    text-align: center;
  }

  .links {
    margin: 1.25rem 0 0;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
    text-align: center;
  }

  .links a {
    color: var(--accent);
    font-weight: 600;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }
</style>
