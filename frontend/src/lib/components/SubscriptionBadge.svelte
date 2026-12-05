<script lang="ts">
  import type { SubscriptionInfo } from "$lib/api";
  import { getSubscriptionBadge } from "$lib/billing";

  let { subscription }: { subscription?: SubscriptionInfo | null } = $props();

  const badge = $derived(getSubscriptionBadge(subscription));
</script>

<span class="sub-badge tone-{badge.tone}">{badge.label}</span>

<style>
  .sub-badge {
    display: inline-block;
    border-radius: var(--br-full);
    padding: 0.2rem 0.65rem;
    font-weight: 600;
    font-size: var(--fs-xs);
    white-space: nowrap;
  }

  .tone-success {
    background: #edf9f1;
    color: #166534;
  }

  .tone-warning {
    background: #fef9e7;
    color: #92400e;
  }

  .tone-danger {
    background: var(--accent-tint);
    color: var(--accent);
  }

  .tone-admin {
    background: var(--ink);
    color: var(--surface);
  }

  .tone-neutral {
    background: var(--surface-subtle);
    color: var(--ink-muted);
  }
</style>
