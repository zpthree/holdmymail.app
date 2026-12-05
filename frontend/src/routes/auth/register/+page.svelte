<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import { enhance } from "$app/forms";
  import { page } from "$app/state";
  import { computeYearlySavingsPercent, formatPrice } from "$lib/billing";
  import SEO from "$lib/components/SEO.svelte";

  let name = $state("");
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
    if (form?.name) {
      name = form.name;
    }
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
    <p class="success centered"><HeroIcon name="check" /> Verification email sent!</p>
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
      Name
      <input
        type="text"
        name="name"
        bind:value={name}
        placeholder="Jane Doe"
        autocomplete="name"
        maxlength="100"
      />
    </label>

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
      {@const savings = computeYearlySavingsPercent(
        pricing.plans.monthly,
        pricing.plans.yearly,
      )}
      <fieldset>
        <legend>Subscription plan</legend>
        <div class="plan-options">
          {#each ["monthly", "yearly"] as cadence}
            {@const annual = cadence === "yearly"}
            {@const plan = annual
              ? pricing.plans.yearly
              : pricing.plans.monthly}
            {#if plan}
              <label class="plan-option">
                <span class="plan-title">
                  <input
                    type="radio"
                    name="interval"
                    value={annual ? "year" : "month"}
                    checked={annual === Boolean(preferYear)}
                  />
                  {annual ? "Yearly" : "Monthly"}
                </span>
                <span class="plan-price">
                  <strong>{formatPrice(plan.unitAmount, plan.currency)}</strong>
                  /{annual ? "year" : "month"}
                </span>
                {#if annual && savings}
                  <span class="plan-savings">Save {savings}%</span>
                {/if}
              </label>
            {/if}
          {/each}
        </div>
        {#if pricing.trialDays > 0}
          <span class="hint"
            >Your first {pricing.trialDays} days are free. Your selected plan renews
            automatically unless you cancel.</span
          >
        {/if}
      </fieldset>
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

  fieldset {
    margin: 0;
    border: 0;
    padding: 0;
    min-width: 0;
  }

  legend {
    margin-bottom: 0.4rem;
    padding: 0;
    font-weight: 600;
    font-size: 0.88rem;
  }

  .plan-options {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: 0.5rem;
  }

  .plan-option {
    align-items: flex-start;
    gap: 0.45rem;
    cursor: pointer;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    padding: 0.7rem;
  }

  .plan-option:has(:checked) {
    box-shadow: inset 0 0 0 1px var(--ink);
    border-color: var(--ink);
    background: color-mix(in srgb, var(--accent-fill) 9%, var(--surface));
  }

  .plan-option:has(:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .plan-title {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .plan-title input {
    margin: 0;
    accent-color: var(--ink);
  }

  .plan-price {
    color: var(--ink-muted);
    font-weight: 400;
    font-size: 0.78rem;
  }

  .plan-price strong {
    color: var(--ink);
    font-size: 1.05rem;
  }

  .plan-savings {
    border-radius: 999px;
    background: var(--accent-fill);
    padding: 0.12rem 0.45rem;
    color: #171717;
    font-size: 0.7rem;
  }

  fieldset .hint {
    display: block;
    margin-top: 0.45rem;
  }

  input:not([type="radio"]) {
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
