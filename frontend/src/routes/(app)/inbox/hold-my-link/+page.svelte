<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import headshot from "$lib/images/zachpatrick-headshot.png";
  let { shallow = false }: { shallow?: boolean } = $props();
</script>

<SEO
  path="/inbox/hold-my-link"
  data={{
    meta_title: "Save links from anywhere",
    meta_description:
      "A quick guide to saving links from anywhere with Hold My Mail.",
  }}
/>

<div class="email-container">
  <nav>
    {#if !shallow}
      <a href="/" class="back"><HeroIcon name="arrow-left" /> Back to Inbox</a>
    {/if}
  </nav>

  <header class="page-title">
    <h1>Save links from anywhere</h1>
  </header>

  <div class="email-view">
    <article>
      <header>
        <div class="meta">
          <div class="from">
            <strong>From:</strong>
            <a href={`/`}>Hold My Mail</a>
          </div>
          <div class="to">
            <strong>To:</strong>
            You
          </div>
          <div class="date">
            <strong>Date:</strong>
            Feb 20, 2026, 9:14 AM
          </div>
        </div>
      </header>

      <div class="body">
        <p>Howdy!</p>

        <p>
          As part of your Hold My Mail subscription, you get access to the <a
            href="https://chromewebstore.google.com/detail/hold-my-link/afnocnphhpklmalefkmocoofjpkmfdca?authuser=0&hl=en"
            target="_blank"
            rel="noopener noreferrer"
            >Hold My Link Chrome extension
          </a>. This allows you to save links from anywhere to your account, and
          read them later.
        </p>

        <p>
          Just install the extension (currently only available for Chrome) and
          click the extension icon whenever you want to save a link to your
          account.
        </p>

        <div>
          <img
            src="https://meedyuh.zachpatrick.com/hold-my-links-extension.webp"
            alt="Hold My Link preview"
            width="100%"
            height="auto"
          />
        </div>

        <p style="margin-top: 1rem;">
          The link will be saved to your account, where you can read it later.
        </p>

        <div>
          <img
            src="https://meedyuh.zachpatrick.com/hold-my-links-list.webp"
            alt="Hold My Link list"
            width="100%"
            height="auto"
          />
        </div>

        <div class="cta" style="margin-bottom: 1rem;">
          <a href="/auth/register" class="btn-get-started btn btn-accent"
            >Get started for free</a
          >
        </div>
        <div class="cta" style="margin-top: 0;">
          <a
            href="https://chromewebstore.google.com/detail/hold-my-link/afnocnphhpklmalefkmocoofjpkmfdca?authuser=0&hl=en"
            target="_blank"
            rel="noopener noreferrer"
            class="btn-get-started btn btn-black">Install the extension</a
          >
        </div>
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
            <p style="margin-bottom: -0.25rem;font-weight: 500;">
              Zach Patrick
            </p>
            <p style="font-size: var(--fs-xs);">
              Building things on the internet
            </p>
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

  nav {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    margin-bottom: 1.5rem;
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 0.9rem;
  }

  .back {
    margin-right: auto;
    color: var(--ink-muted);
    font-weight: 500;
    font-size: var(--fs-sm);
    text-decoration: none;

    &:hover {
      color: var(--ink);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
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

  .body p {
    margin: 0 0 1rem;
    color: var(--ink-muted);
    line-height: 1.65;
  }

  .body img {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-md);
  }

  .author {
    display: flex;
    align-items: center;
    gap: 0.65rem;

    .headshot {
      border: none;
      border-radius: var(--br-circle);
      width: 40px;
      height: 40px;
      object-fit: cover;
    }

    p {
      margin: 0;
    }
  }

  .cta {
    margin-block: 1.5rem;
  }
</style>
