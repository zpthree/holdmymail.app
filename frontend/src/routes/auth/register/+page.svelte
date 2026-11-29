<script lang="ts">
  import { enhance } from "$app/forms";
  import { page } from "$app/state";
  import { formatPrice } from "$lib/billing";
  import SEO from "$lib/components/SEO.svelte";

  let email = $state("");
  let username = $state("");
  let loading = $state(false);
  let { form, data } = $props();
  const pricing = $derived(data.pricing);
  const hasPlans = $derived(
    Boolean(pricing?.plans.monthly || pricing?.plans.yearly),
  );
  const preferYear = $derived(
    pricing?.plans.yearly &&
      (!pricing.plans.monthly ||
        page.url.searchParams.get("interval") === "year"),
  );
  const registeredEmail = $derived(form?.email || data.email || email);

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

{#if form?.registered || data.checkout}
  {#if data.checkout === "canceled"}
    <h1>Finish your signup</h1>
    <p>Your account was created. Checkout is still pending.</p>
    {#if data.resume}
      <a class="btn btn-accent" href={data.resume}>Resume checkout</a>
    {/if}
  {:else}
    <h1>Check your email</h1>
  {/if}
  {#if form?.checkoutUnavailable}
    <p>
      Checkout is temporarily unavailable. Verify your email and sign in to
      finish subscribing.
    </p>
  {/if}
  <p class="success">
    We sent a verification link to {#if registeredEmail}<strong
        >{registeredEmail}</strong
      >{:else}your email address{/if}. Click the link in the email to activate
    your account.
  </p>
  <p class="hint centered">Didn't get the email? Check your spam folder.</p>
  <form method="POST" use:enhance class="centered">
    {#if registeredEmail}
      <input type="hidden" name="email" value={registeredEmail} />
    {:else}
      <label>Email <input type="email" name="email" required /></label>
    {/if}
    <button class="btn btn-black" formaction="?/resendVerification"
      >Resend verification email</button
    >
  </form>
  {#if form?.error}
    <p class="error">{form.error}</p>
  {/if}
  {#if form?.resent}
    <p class="success centered">✓ Verification email sent!</p>
  {/if}
  <p class="links">
    <a href="/auth/login">Back to login</a>
  </p>
{:else}
  <h1>
    {hasPlans && pricing && pricing.trialDays > 0
      ? "Start your free trial"
      : "Create account"}
  </h1>

  <form
    method="POST"
    action="?/register"
    use:enhance={() => {
      loading = true;
      return async ({ result, update }) => {
        if (result.type === "redirect") {
          window.location.assign(result.location);
          return;
        }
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

    {#if hasPlans && pricing}
      <label>
        Subscription plan
        <select name="interval">
          {#if pricing.plans.monthly}
            <option value="month" selected={!preferYear}
              >Monthly · {formatPrice(
                pricing.plans.monthly.unitAmount,
                pricing.plans.monthly.currency,
              )}/month</option
            >
          {/if}
          {#if pricing.plans.yearly}
            <option value="year" selected={Boolean(preferYear)}
              >Yearly · {formatPrice(
                pricing.plans.yearly.unitAmount,
                pricing.plans.yearly.currency,
              )}/year</option
            >
          {/if}
        </select>
        {#if pricing.trialDays > 0}
          <span class="hint"
            >Your first {pricing.trialDays} days are free. Your selected plan renews
            automatically unless you cancel.</span
          >
        {/if}
      </label>
    {/if}

    <button type="submit" disabled={loading} class="btn btn-accent">
      {loading
        ? "Creating account..."
        : hasPlans
          ? "Continue to checkout"
          : "Create account"}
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

  input,
  select {
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.72rem 0.85rem;
    color: var(--ink);
    font-weight: 400;
    font-size: 0.96rem;

    &:focus {
      outline: none;
      box-shadow: 0 0 0 3px var(--accent-ring);
      border-color: var(--accent);
    }
  }

  .username-bar {
    display: flex;
    align-items: stretch;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    overflow: hidden;

    &:focus-within {
      box-shadow: 0 0 0 3px var(--accent-ring);
      border-color: var(--accent);
    }
  }

  .username-bar input {
    flex: 1;
    box-shadow: none;
    border: none;
    padding-right: 0.35rem;
    min-width: 0;

    &:focus {
      box-shadow: none;
      border: none;
    }
  }

  .username-domain {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    padding-right: 0.75rem;
    color: var(--ink-subtle);
    font-weight: 400;
    font-size: 0.84rem;
    user-select: none;
    white-space: nowrap;
  }

  .btn {
    padding: 0.78rem 1.25rem;
    width: 100%;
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
