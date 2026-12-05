<script lang="ts">
  import type { Snippet } from "svelte";
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import headshot from "$lib/images/zachpatrick-headshot.png";

  let {
    path,
    title,
    description,
    date = "Feb 20, 2026, 9:14 AM",
    shallow = false,
    children,
  }: {
    path: string;
    title: string;
    description: string;
    date?: string;
    shallow?: boolean;
    children: Snippet;
  } = $props();
</script>

<SEO
  {path}
  data={{
    meta_title: title,
    meta_description: description,
  }}
/>

<div class="email-container">
  <nav class="back-nav">
    {#if !shallow}
      <a href="/" class="back"><HeroIcon name="arrow-left" /> Back to Inbox</a>
    {/if}
  </nav>

  <header class="page-title">
    <h1>{title}</h1>
  </header>

  <div class="email-view">
    <article>
      <header>
        <div class="meta">
          <div class="from">
            <strong>From:</strong>
            <a href="/">Hold My Mail</a>
          </div>
          <div class="to">
            <strong>To:</strong>
            You
          </div>
          <div class="date">
            <strong>Date:</strong>
            {date}
          </div>
        </div>
      </header>

      <div class="body">
        {@render children()}

        <p>---</p>

        <div class="author">
          <img
            class="headshot"
            src={headshot}
            alt="Zach Patrick"
            width="32"
            height="32"
          />
          <div>
            <p class="author-name">Zach Patrick</p>
            <p class="author-bio">Building things on the internet</p>
          </div>
        </div>
      </div>
    </article>
  </div>
</div>

<style>
  .email-container {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
    background-color: var(--paper-surface);
    background-image: var(--newsprint-texture);
    background-size: 400px 400px;
  }

  .page-title h1 {
    margin: 0 0 1.25rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    line-height: 1.2;
    letter-spacing: -0.025em;
  }

  article {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: transparent;
    overflow: hidden;
  }

  article header {
    border-bottom: 1px solid var(--border-hairline);
    background-color: color-mix(in srgb, var(--ink) 3%, var(--paper-surface));
    padding: 1.15rem 1.35rem;
  }

  .meta {
    color: var(--ink-muted);
    font-size: var(--fs-sm);
    line-height: 1.65;
  }

  .meta strong {
    display: inline-block;
    width: 3.25rem;
    color: var(--ink-subtle);
    font-weight: 600;
  }

  .meta .from a {
    color: var(--ink);
    font-weight: 500;
    text-decoration: none;

    &:hover {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .body {
    margin: auto;
    padding: 1.5rem;
    max-width: 640px;
  }

  .body :global(p) {
    margin: 0 0 1rem;
    color: var(--ink-muted);
    line-height: 1.65;
  }

  .body :global(img) {
    border-radius: var(--br-md);
  }

  .body :global(.cta) {
    margin-block: 1.5rem;
  }

  .author {
    display: flex;
    align-items: center;
    gap: 0.65rem;

    .headshot {
      margin: 0;
      border: none;
      border-radius: var(--br-circle);
      width: 40px;
      height: 40px;
      object-fit: cover;
    }

    p {
      margin: 0;
    }

    .author-name {
      margin-bottom: -0.25rem;
      font-weight: 500;
    }

    .author-bio {
      font-size: var(--fs-xs);
    }
  }
</style>
