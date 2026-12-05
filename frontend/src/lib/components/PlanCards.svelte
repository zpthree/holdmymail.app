<script lang="ts">
  import type { BillingInterval, BillingPlansResponse } from "$lib/api";
  import { computeYearlySavingsPercent, formatPrice } from "$lib/billing";

  let {
    plans,
    trialEligible = true,
    headingLevel = "h2",
    variant = "billing",
    loadingInterval = null,
    onSelect,
  }: {
    plans: BillingPlansResponse;
    trialEligible?: boolean;
    headingLevel?: "h2" | "h3";
    variant?: "marketing" | "billing";
    loadingInterval?: BillingInterval | null;
    onSelect?: (interval: BillingInterval) => void;
  } = $props();

  const showTrial = $derived(trialEligible && plans.trialDays > 0);
  const savingsPercent = $derived(
    computeYearlySavingsPercent(plans.plans.monthly, plans.plans.yearly),
  );
</script>

<div class="plans-grid" class:marketing={variant === "marketing"}>
  {#if plans.plans.monthly}
    {@const monthly = plans.plans.monthly}
    <article class="plan-card">
      <div class="plan-head">
        <svelte:element this={headingLevel} class="plan-title">Monthly</svelte:element>
        {#if showTrial}
          <span class="pill">{plans.trialDays}-day free trial</span>
        {/if}
      </div>
      <p class="price">
        <span class="amount">{formatPrice(monthly.unitAmount, monthly.currency)}</span>
        <span class="per">/ month</span>
      </p>
      <p class="plan-desc">
        {#if variant === "marketing"}
          Flexible month-to-month billing. Cancel anytime.
        {:else}
          Pay month-to-month. Cancel or switch to annual anytime.
        {/if}
      </p>
      {#if onSelect}
        <button
          type="button"
          class="btn btn-white plan-cta"
          disabled={loadingInterval !== null}
          onclick={() => onSelect("month")}
        >
          {#if loadingInterval === "month"}
            Redirecting to Stripe…
          {:else if showTrial}
            Start {plans.trialDays}-day free trial
          {:else}
            Subscribe monthly
          {/if}
        </button>
      {:else}
        <a href="/auth/register?interval=month" class="btn btn-white plan-cta">
          {showTrial ? `Start ${plans.trialDays}-day free trial` : "Get started"}
        </a>
      {/if}
    </article>
  {/if}

  {#if plans.plans.yearly}
    {@const yearly = plans.plans.yearly}
    {@const monthlyEquiv = formatPrice(
      Math.round(yearly.unitAmount / 12),
      yearly.currency,
    )}
    <article class="plan-card featured">
      <div class="plan-head">
        <svelte:element this={headingLevel} class="plan-title">Yearly</svelte:element>
        {#if savingsPercent}
          <span class="pill accent">Save {savingsPercent}%</span>
        {:else if showTrial}
          <span class="pill accent">{plans.trialDays}-day free trial</span>
        {/if}
      </div>
      <p class="price">
        <span class="amount">{formatPrice(yearly.unitAmount, yearly.currency)}</span>
        <span class="per">/ year</span>
      </p>
      <p class="plan-desc">
        {#if variant === "marketing"}
          Equivalent to {monthlyEquiv}/month, billed annually.
        {:else if showTrial}
          Includes a {plans.trialDays}-day free trial. Equivalent to {monthlyEquiv}/mo.
        {:else}
          Best value. Equivalent to {monthlyEquiv}/mo.
        {/if}
      </p>
      {#if onSelect}
        <button
          type="button"
          class="btn btn-accent plan-cta"
          disabled={loadingInterval !== null}
          onclick={() => onSelect("year")}
        >
          {#if loadingInterval === "year"}
            Redirecting to Stripe…
          {:else if showTrial}
            Start {plans.trialDays}-day free trial
          {:else}
            Subscribe yearly
          {/if}
        </button>
      {:else}
        <a href="/auth/register?interval=year" class="btn btn-accent plan-cta">
          {showTrial ? `Start ${plans.trialDays}-day free trial` : "Get started"}
        </a>
      {/if}
    </article>
  {/if}
</div>

<style>
  .plans-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.5rem;
    margin-bottom: 1.5rem;
  }

  .plans-grid.marketing {
    margin-bottom: 0;
    max-width: 760px;
  }

  @media (min-width: 640px) {
    .plans-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  .plan-card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    padding: 1.75rem;
  }

  .plan-card.featured {
    border-width: 2px;
    border-color: var(--accent);
  }

  .plan-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  .plan-title {
    margin: 0;
    color: var(--ink);
    font-weight: 700;
    font-size: 1.2rem;
  }

  .pill {
    border-radius: var(--br-full);
    background: var(--surface-subtle);
    padding: 0.2rem 0.65rem;
    color: var(--ink-muted);
    font-weight: 600;
    font-size: 0.78rem;
    white-space: nowrap;
  }

  .pill.accent {
    background: var(--accent-fill);
    color: var(--on-accent);
  }

  .price {
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    margin: 0 0 0.65rem;
    color: var(--ink);
  }

  .amount {
    color: var(--ink);
    font-weight: 700;
    font-size: 2.25rem;
    line-height: 1;
    letter-spacing: -0.02em;
  }

  .per {
    color: var(--ink-subtle);
    font-size: 0.95rem;
  }

  .plan-desc {
    flex: 1;
    margin: 0 0 1.5rem;
    color: var(--ink-muted);
    font-size: 0.94rem;
    line-height: 1.55;
  }

  .plan-cta {
    box-sizing: border-box;
    width: 100%;
    padding: 0.8rem 1.25rem;
    font-weight: 700;
    font-size: 0.96rem;
  }
</style>
