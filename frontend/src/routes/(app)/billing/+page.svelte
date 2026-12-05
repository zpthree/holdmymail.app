<script lang="ts">
  import { onMount } from "svelte";
  import { invalidateAll, replaceState } from "$app/navigation";
  import { auth } from "$lib/stores/auth";
  import {
    billingApi,
    type BillingInterval,
    type SubscriptionInfo,
  } from "$lib/api";
  import { formatSubscriptionSummary } from "$lib/billing";
  import PlanCards from "$lib/components/PlanCards.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import SubscriptionBadge from "$lib/components/SubscriptionBadge.svelte";

  let { data } = $props();

  let syncedSub = $state<SubscriptionInfo | null>(null);
  let syncing = $state(false);
  let checkoutLoading = $state<BillingInterval | null>(null);
  let portalLoading = $state(false);
  let message = $state("");
  let error = $state("");

  const subscription = $derived(syncedSub ?? data.status.subscription);
  const plans = $derived(data.plans);
  const hasLiveStripeSub = $derived(
    subscription.status === "active" ||
      subscription.status === "trialing" ||
      subscription.status === "past_due" ||
      subscription.status === "unpaid" ||
      subscription.status === "paused",
  );
  const username = $derived($auth.user?.username ?? data.user?.username ?? "");

  onMount(async () => {
    const token = $auth.token ?? data.token;
    if (!token) return;

    if (data.checkoutState === "success") {
      syncing = true;
      error = "";
      try {
        const res = await billingApi.syncCheckout(
          token,
          data.sessionId || undefined,
        );
        syncedSub = res.subscription;
        if (res.subscription.hasAccess) {
          message =
            res.subscription.status === "trialing"
              ? "Your free trial is active. Welcome to Hold My Mail!"
              : "Your subscription is active. Welcome to Hold My Mail!";
        } else {
          message =
            "Checkout received. Your subscription status will update momentarily.";
        }
        await invalidateAll();
      } catch (err) {
        error =
          err instanceof Error
            ? err.message
            : "Could not verify checkout status";
      } finally {
        syncing = false;
        replaceState("/billing", {});
      }
    } else if (data.checkoutState === "canceled") {
      message = "Checkout was canceled. You can subscribe whenever you're ready.";
      replaceState("/billing", {});
    }
  });

  async function startCheckout(interval: BillingInterval) {
    const token = $auth.token ?? data.token;
    if (!token) return;
    checkoutLoading = interval;
    error = "";
    try {
      const { url } = await billingApi.createCheckout(interval, token);
      window.location.href = url;
    } catch (err) {
      error =
        err instanceof Error ? err.message : "Could not start checkout session";
      checkoutLoading = null;
    }
  }

  async function openPortal() {
    const token = $auth.token ?? data.token;
    if (!token) return;
    portalLoading = true;
    error = "";
    try {
      const { url } = await billingApi.createPortal(token, "/billing");
      window.location.href = url;
    } catch (err) {
      error =
        err instanceof Error ? err.message : "Could not open billing portal";
      portalLoading = false;
    }
  }

  async function refreshStatus() {
    const token = $auth.token ?? data.token;
    if (!token) return;
    syncing = true;
    error = "";
    try {
      const res = await billingApi.syncCheckout(token);
      syncedSub = res.subscription;
      await invalidateAll();
      message = "Subscription status refreshed.";
    } catch (err) {
      error =
        err instanceof Error ? err.message : "Failed to refresh status";
    } finally {
      syncing = false;
    }
  }
</script>

<SEO
  path="/billing"
  data={{
    meta_title: "Subscription & Billing",
    meta_description: "Manage your Hold My Mail subscription and billing.",
  }}
/>

<div class="billing-page">
  <header class="page-header">
    <h1>Subscription</h1>
    {#if !subscription.hasAccess}
      <p class="subtitle">
        Start your {plans.trialDays > 0 && subscription.trialEligible
          ? `${plans.trialDays}-day free trial`
          : "subscription"} to unlock your personal
        <code>{username || "you"}@inbox.holdmymail.app</code> address, scheduled digests,
        and saved links library.
      </p>
    {:else}
      <p class="subtitle">
        Manage your Hold My Mail plan, payment method, and invoices.
      </p>
    {/if}
  </header>

  {#if syncing}
    <div class="toast info">Confirming your subscription with Stripe…</div>
  {/if}
  {#if message}
    <div class="toast success">{message}</div>
  {/if}
  {#if error}
    <div class="toast error">{error}</div>
  {/if}

  {#if subscription.status === "past_due" || subscription.status === "unpaid"}
    <section class="card alert-card">
      <h2>Action required: payment failed</h2>
      <p>
        We couldn't process your latest payment, so access to your inbox and
        scheduled digests is paused. Update your payment method in the billing
        portal to restore access right away.
      </p>
      <button
        type="button"
        class="btn btn-accent"
        onclick={openPortal}
        disabled={portalLoading}
      >
        {portalLoading ? "Opening portal…" : "Update payment method"}
      </button>
    </section>
  {/if}

  {#if subscription.hasAccess || hasLiveStripeSub || subscription.hasCustomer}
    <section class="card status-card">
      <div class="status-top">
        <div>
          <h2>Current Plan</h2>
          <p class="plan-meta">
            {formatSubscriptionSummary(subscription)}
          </p>
        </div>
        <SubscriptionBadge {subscription} />
      </div>

      <div class="status-actions">
        {#if subscription.hasAccess}
          <a href="/digests" class="btn btn-black">Go to Digests</a>
        {/if}
        {#if subscription.hasCustomer}
          <button
            type="button"
            class="btn btn-white"
            onclick={openPortal}
            disabled={portalLoading}
          >
            {portalLoading ? "Opening…" : "Manage Billing"}
          </button>
          <button
            type="button"
            class="link-action"
            onclick={refreshStatus}
            disabled={syncing}
          >
            {syncing ? "Refreshing…" : "Refresh status"}
          </button>
        {/if}
      </div>
    </section>
  {/if}

  {#if !hasLiveStripeSub && !subscription.isAdminBypass}
    <section class="plans-section">
      {#if !plans.configured}
        <div class="card">
          <h2>Stripe billing is not configured</h2>
          <p class="hint">
            Set <code>STRIPE_SECRET_KEY</code>,
            <code>STRIPE_WEBHOOK_SECRET</code>,
            <code>STRIPE_PRICE_MONTHLY_ID</code>, and
            <code>STRIPE_PRICE_YEARLY_ID</code> in the backend environment to enable
            subscriptions.
          </p>
        </div>
      {:else}
        <PlanCards
          {plans}
          trialEligible={subscription.trialEligible}
          headingLevel="h2"
          variant="billing"
          loadingInterval={checkoutLoading}
          onSelect={startCheckout}
        />
      {/if}

      <section class="card included-card">
        <h2>Everything included</h2>
        <ul class="features-list">
          <li>
            Personal <code>@inbox.holdmymail.app</code> email address
          </li>
          <li>Daily, weekly, or monthly digests on your exact schedule</li>
          <li>Per-sender delivery schedules, colors, and tags</li>
          <li>Saved links library with the Hold My Link Chrome extension</li>
          <li>Optional public links feed you can share with anyone</li>
        </ul>
      </section>
    </section>
  {/if}

  <div class="footer-note">
    <span>Signed in as <strong>{username}</strong>.</span>
    <a href="/user/{username}">Account settings</a>
    &middot;
    <a href="/auth/logout" data-sveltekit-preload-data="off">Log out</a>
  </div>
</div>

<style>
  .billing-page {
    margin: 0 auto;
    padding: clamp(1.75rem, 4vw, 2.75rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: 760px;
  }

  .page-header {
    margin-bottom: 2rem;
    border-bottom: 4px double var(--ink);
    padding-bottom: 1.25rem;
  }

  h1 {
    margin: 0 0 0.5rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
  }

  .subtitle {
    margin: 0;
    color: var(--ink-muted);
    font-size: 1rem;
    line-height: 1.6;
  }

  code {
    border-radius: var(--br-sm);
    background: var(--surface-subtle);
    border: 1px solid var(--border-hairline);
    padding: 0.08rem 0.35rem;
    color: var(--ink);
    font-size: 0.9em;
    font-family: inherit;
  }

  .toast {
    margin-bottom: 1.5rem;
    border-radius: var(--br-sm);
    padding: 0.75rem 1rem;
    font-weight: 500;
    font-size: var(--fs-sm);
  }

  .toast.info {
    border: 1px solid var(--border-hairline);
    background: var(--surface-subtle);
    color: var(--ink);
  }

  .toast.error {
    border: 1px solid var(--accent-border);
    background: var(--accent-tint);
    color: var(--accent);
  }

  .card {
    margin-bottom: 1.5rem;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    padding: 1.5rem;
  }

  .card h2 {
    margin: 0 0 0.45rem;
    font-weight: 700;
    font-size: 1.15rem;
  }

  .alert-card {
    border-color: var(--accent);
    background: oklch(from var(--accent) l c h / 0.02);
  }

  .alert-card h2 {
    color: var(--accent);
  }

  .alert-card p {
    margin: 0 0 1.25rem;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
    line-height: 1.6;
  }

  .status-top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
  }

  .plan-meta {
    margin: 0;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
  }

  .status-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
    margin-top: 1.25rem;
  }

  .status-actions .btn {
    padding-inline: 1.25rem;
  }

  .link-action {
    cursor: pointer;
    border: none;
    background: none;
    padding: 0.25rem 0.5rem;
    color: var(--ink-muted);
    font: inherit;
    font-size: var(--fs-sm);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .link-action:hover {
    color: var(--ink);
  }

  .included-card {
    background: var(--surface-subtle);
  }

  .included-card h2 {
    margin-bottom: 0.75rem;
  }

  .features-list {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    margin: 0;
    padding-left: 1.25rem;
    color: var(--ink-muted);
    font-size: 0.92rem;
    line-height: 1.55;
  }

  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: var(--fs-sm);
    line-height: 1.55;
  }

  .footer-note {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.5rem;
    margin-top: 2rem;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
  }

  .footer-note strong {
    color: var(--ink);
  }

  .footer-note a {
    color: var(--ink-muted);
    text-decoration: none;

    &:hover {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }
</style>
