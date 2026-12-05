<script lang="ts">
  import type { Snippet } from "svelte";
  import Footer from "$lib/components/Footer.svelte";
  import Header from "$lib/components/Header.svelte";
  import MobileMenu from "$lib/components/MobileMenu.svelte";
  import SEO from "$lib/components/SEO.svelte";

  let {
    path,
    title,
    description,
    updated,
    children,
  }: {
    path: string;
    title: string;
    description: string;
    updated: string;
    children: Snippet;
  } = $props();

  let isMobileMenuOpen = $state(false);
</script>

<SEO
  {path}
  data={{
    meta_title: title,
    meta_description: description,
  }}
/>

<Header bind:isMobileMenuOpen />
<MobileMenu bind:isMobileMenuOpen />

<main class="legal-page">
  <div class="legal-content">
    <h1>{title}</h1>
    <p class="updated">Last updated: {updated}</p>
    {@render children()}
  </div>
</main>

<Footer />

<style>
  .legal-page {
    flex: 1;
  }

  .legal-content {
    margin: 0 auto;
    padding: clamp(2rem, 5vw, 3.25rem) clamp(1.25rem, 4vw, 2rem) 4rem;
    max-width: var(--container-width);
    line-height: 1.7;
  }

  h1 {
    margin: 0 0 0.35rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    letter-spacing: -0.025em;
  }

  .updated {
    margin: 0 0 2rem;
    border-bottom: 4px double var(--ink);
    padding-bottom: 1.25rem;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
  }

  .legal-content :global(section) {
    margin-bottom: 2rem;
  }

  .legal-content :global(h2) {
    margin: 0 0 0.55rem;
    font-weight: 700;
    font-size: 1.18rem;
  }

  .legal-content :global(h3) {
    margin: 1.15rem 0 0.3rem;
    font-weight: 600;
    font-size: 1rem;
  }

  .legal-content :global(p) {
    margin: 0 0 0.85rem;
    color: var(--ink-muted);
    font-size: 0.96rem;
  }

  .legal-content :global(ul) {
    margin: 0 0 0.85rem;
    padding-left: 1.25rem;
    color: var(--ink-muted);
    font-size: 0.96rem;
  }

  .legal-content :global(li) {
    margin-bottom: 0.35rem;
  }

  .legal-content :global(a) {
    color: var(--accent);
    font-weight: 500;
    text-underline-offset: 2px;

    &:hover {
      color: var(--ink);
    }
  }
</style>
