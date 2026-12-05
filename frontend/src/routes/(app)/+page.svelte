<script lang="ts">
  import HeroIcon from "$lib/components/HeroIcon.svelte";
  import CloseIcon from "$lib/components/CloseIcon.svelte";
  import { lockDialogScroll } from "$lib/modalScrollLock";
  import { enhance } from "$app/forms";
  import type { SubmitFunction } from "@sveltejs/kit";
  import Logo from "$lib/components/StampLogo.svelte";
  import SEO from "$lib/components/SEO.svelte";
  import { computeYearlySavingsPercent, formatPrice } from "$lib/billing";

  let { data, form } = $props();

  let checking = $state<"home" | "cta" | null>(null);
  let showClaimError = $state(true);
  const plans = $derived(data.plans);
  const yearlySavings = $derived(
    computeYearlySavingsPercent(plans.plans.monthly, plans.plans.yearly),
  );

  interface ScreenshotItem {
    title: string;
    caption: string;
    filename: string;
    alt: string;
  }

  const screenshots: ScreenshotItem[] = [
    {
      title: "Digest Archive",
      caption:
        "Every delivered digest organized chronologically by month, ready whenever you want to revisit an issue.",
      filename: "digest-archive",
      alt: "Hold My Mail digest archive listing",
    },
    {
      title: "Focused Digest View",
      caption:
        "Read all of your held newsletters and saved links together in one calm, distraction-free issue.",
      filename: "digest-reader",
      alt: "Hold My Mail single digest view",
    },
    {
      title: "Saved Links Library",
      caption:
        "A clean reading list for articles you save from around the web, enriched with previews and tags.",
      filename: "saved-links",
      alt: "Hold My Mail saved links listing",
    },
    {
      title: "Single Link View",
      caption:
        "Open, organize, or tag individual saved links—automatically included in your next digest.",
      filename: "link-detail",
      alt: "Hold My Mail single link detail view",
    },
    {
      title: "Per-Sender Controls",
      caption:
        "Group sources by tag, assign colors, and customize delivery schedules for each newsletter individually.",
      filename: "sender-history",
      alt: "Hold My Mail sender source settings and history",
    },
    {
      title: "Hold My Link Extension",
      caption:
        "Clip any webpage straight from Chrome in one click so it lands right alongside your newsletters.",
      filename: "chrome-extension",
      alt: "Hold My Link Chrome extension popup",
    },
  ];

  let preview: HTMLDialogElement;
  let track: HTMLDivElement;
  let activeIndex = $state(0);
  const activeScreenshot = $derived(screenshots[activeIndex]);

  function openPreview(index: number) {
    preview.showModal();
    activeIndex = index;
    track.scrollLeft = index * track.clientWidth;
  }

  function moveSlide(direction: number) {
    const next = (activeIndex + direction + screenshots.length) % screenshots.length;
    track.scrollLeft = next * track.clientWidth;
    activeIndex = next;
  }

  const checkAddress: SubmitFunction = ({ formData, cancel }) => {
    if (checking) return cancel();
    showClaimError = true;
    checking = formData.get("source") === "cta" ? "cta" : "home";
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        checking = null;
      }
    };
  };

  function handleWindowKeydown(event: KeyboardEvent) {
    if (!preview?.open) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      moveSlide(event.key === "ArrowLeft" ? -1 : 1);
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#snippet screenshot(shot: ScreenshotItem)}
  <picture class="gallery-screenshot">
    <source
      media="(width < 768px) and (prefers-color-scheme: dark)"
      srcset={`/screenshots/${shot.filename}-mobile-dark.webp?v=20261203-1`}
    />
    <source
      media="(width < 768px)"
      srcset={`/screenshots/${shot.filename}-mobile.webp?v=20261203-1`}
    />
    <source
      media="(prefers-color-scheme: dark)"
      srcset={`/screenshots/${shot.filename}-dark.webp?v=20261203-1`}
    />
    <img src={`/screenshots/${shot.filename}.webp?v=20261203-1`} alt={shot.alt} loading="lazy" />
  </picture>
{/snippet}

<dialog bind:this={preview} use:lockDialogScroll class="lightbox" aria-label="Screenshot gallery">
  <button type="button" class="lightbox-backdrop" tabindex="-1"
    aria-label="Close screenshot preview" onclick={() => preview.close()}></button>
  <div class="lightbox-dialog">
    <div class="lightbox-bar">
      <div aria-live="polite" aria-atomic="true">
        <p class="lightbox-title">{activeScreenshot.title}</p>
        <p class="lightbox-caption">{activeScreenshot.caption}</p>
      </div>
      <button type="button" class="lightbox-close" aria-label="Close screenshot preview" onclick={() => preview.close()}>
        <CloseIcon />
      </button>
    </div>
    <div class="lightbox-media" bind:this={track}
      onscroll={() => {
        if (track.clientWidth) activeIndex = Math.round(track.scrollLeft / track.clientWidth);
      }}>
      {#each screenshots as shot, index}
        <div class="lightbox-slide" aria-hidden={index !== activeIndex}>
          {@render screenshot(shot)}
        </div>
      {/each}
    </div>
    <div class="lightbox-controls">
      <button type="button" aria-label="Previous screenshot" onclick={() => moveSlide(-1)}><HeroIcon name="arrow-left" /></button>
      <span>{activeIndex + 1} / {screenshots.length}</span>
      <button type="button" aria-label="Next screenshot" onclick={() => moveSlide(1)}><HeroIcon name="arrow-right" /></button>
    </div>
  </div>
</dialog>

<SEO
  path="/"
  data={{
    meta_title: "Scheduled Email Digests for Newsletters and Links",
    meta_description:
      "Give newsletters a dedicated email address, save articles as you browse, and get them together in one email digest on the day and time you choose.",
  }}
/>

<svelte:head>
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "name": "Hold My Mail",
      "url": "https://holdmymail.app/"
    }
  </script>
</svelte:head>

<div class="home-page">
  <header class="masthead">
    <div class="shell masthead-inner">
      <a class="brand" href="/" aria-label="Hold My Mail home">
        <Logo />
        <span class="brand-name">Hold My Mail</span>
      </a>
      <div class="masthead-links">
        <a href="#how-it-works">How it works</a>
        <a href="#screenshots">Screenshots</a>
        <a href="#pricing">Pricing</a>
        <a href="/auth/login">Sign in</a>
        <a href="/auth/register" class="masthead-cta">Get started</a>
      </div>
    </div>
  </header>

  <section class="hero-section">
    <svg class="hero-pattern" aria-hidden="true" focusable="false">
      <defs>
        <g id="hero-envelope" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
          <rect x="-18" y="-12" width="36" height="24" rx="3" />
          <path d="m-17 -10 15 11q2 1.5 4 0l15 -11" />
        </g>
        <pattern id="hero-tile" patternUnits="userSpaceOnUse" width="162" height="130">
          <use href="#hero-envelope" transform="translate(36 32) rotate(-10)" />
          <use href="#hero-envelope" transform="translate(117 97) rotate(7)" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hero-tile)" />
    </svg>
    <div class="shell hero-inner">
      <h1 class="hero-title">Your mail, on your schedule.</h1>

      <div class="hero-bottom">
        <div class="hero-copy">
          <p class="hero-lead">
            One clean digest for newsletters and non-urgent email.
          </p>
          <p>
            Send subscriptions, promotions, and saved articles to a dedicated
            Hold My Mail address. Everything waits quietly out of your inbox
            until the day and time you choose to read.
          </p>
        </div>

        <form
          id="signup"
          method="POST"
          action="?/claim"
          class="hero-signup"
          use:enhance={checkAddress}
        >
          <input type="hidden" name="source" value="home" />
          <label for="home-username" class="signup-label"
            >Create your Hold My Mail email address</label
          >
          <div class="signup-bar">
            <input
              id="home-username"
              type="text"
              name="username"
              value={form?.source === "home" ? form.username : ""}
              readonly={checking !== null}
              oninput={() => { if (form?.source === "home") showClaimError = false; }}
              placeholder="yourname"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              required
            />
            <span class="signup-domain" aria-hidden="true"
              >@inbox.holdmymail.app</span
            >
            <button disabled={checking !== null} type="submit" class="signup-submit">{checking === "home" ? "Checking…" : "Claim"}</button>
          </div>
          {#if showClaimError && !checking && form?.source === "home"}
            <p class="claim-alert" role="alert">{form.error}</p>
          {/if}
        </form>
      </div>
    </div>
  </section>

  <section
    id="how-it-works"
    class="info-banner"
    aria-labelledby="how-it-works-heading"
  >
    <div class="shell">
      <h2 id="how-it-works-heading">How it works</h2>

      <div class="banner-pillars">
        <div class="pillar">
          <span class="pillar-num">01</span>
          <h3>Create your Hold My Mail email address</h3>
          <p>
            Claim your personal <mark>@inbox.holdmymail.app</mark> address and choose
            the inbox where you want your digests delivered.
          </p>
        </div>

        <div class="pillar">
          <span class="pillar-num">02</span>
          <h3>Subscribe and save links</h3>
          <p>
            Sign up for newsletters with your Hold My Mail address, and save
            articles from around the web with the
            <a
              href="https://chromewebstore.google.com/detail/hold-my-link/afnocnphhpklmalefkmocoofjpkmfdca?authuser=0&hl=en"
              target="_blank"
              rel="noopener noreferrer">Hold My Link Chrome extension</a
            >.
          </p>
        </div>

        <div class="pillar">
          <span class="pillar-num">03</span>
          <h3>Read on your schedule</h3>
          <p>
            Everything stays out of your way until digest time—delivered daily,
            weekly, or monthly, with per-sender overrides whenever you want
            them.
          </p>
        </div>
      </div>
    </div>
  </section>

  <section
    id="screenshots"
    class="screenshots-section"
    aria-labelledby="screenshots-heading"
  >
    <div class="shell">
      <div class="section-header">
        <h2 id="screenshots-heading">
          A quieter place for everything worth reading.
        </h2>
        <p class="section-lead">
          Browse past digests, manage every newsletter source, and keep a clean
          library of saved links. Click any screenshot to take a closer look.
        </p>
      </div>

      <div class="screenshots-grid">
        {#each screenshots as shot, index}
          <figure class="screenshot-card">
            <button
              type="button"
              class="screenshot-trigger"
              onclick={() => openPreview(index)}
              aria-label={`View full-size screenshot: ${shot.title}`}
            >
              {@render screenshot(shot)}
            </button>
            <figcaption>
              <h3>{shot.title}</h3>
              <p>{shot.caption}</p>
            </figcaption>
          </figure>
        {/each}
      </div>
    </div>
  </section>

  <section
    id="pricing"
    class="pricing-section"
    aria-labelledby="pricing-heading"
  >
    <div class="shell">
      <div class="section-header">
        <h2 id="pricing-heading">Simple, honest pricing.</h2>
        <p class="section-lead">
          {#if !plans.configured}
            Plan pricing is currently unavailable.
          {:else if plans.trialDays > 0}
            Every plan starts with a {plans.trialDays}-day free trial and
            includes your personal Hold My Mail address, digests, per-sender
            schedules, and saved links.
          {:else}
            One membership includes your personal Hold My Mail address,
            digests, per-sender schedules, and saved links.
          {/if}
        </p>
      </div>

      {#if plans.configured}
        <div class="pricing-grid">
          {#if plans.plans.monthly}
            {@const monthly = plans.plans.monthly}
            <div class="pricing-card">
              <div class="pricing-card-head">
                <h3>Monthly</h3>
                {#if plans.trialDays > 0}
                  <span class="pricing-pill"
                    >{plans.trialDays}-day free trial</span
                  >
                {/if}
              </div>
              <p class="pricing-amount">
                <span>{formatPrice(monthly.unitAmount, monthly.currency)}</span>
                <small>/ month</small>
              </p>
              <p class="pricing-copy">
                Flexible month-to-month billing. Cancel anytime.
              </p>
              <a href="/auth/register?interval=month" class="pricing-btn-secondary">
                {plans.trialDays > 0
                  ? `Start ${plans.trialDays}-day free trial`
                  : "Get started"}
              </a>
            </div>
          {/if}

          {#if plans.plans.yearly}
            {@const yearly = plans.plans.yearly}
            <div class="pricing-card featured">
              <div class="pricing-card-head">
                <h3>Yearly</h3>
                {#if yearlySavings}
                  <span class="pricing-pill accent">Save {yearlySavings}%</span>
                {:else if plans.trialDays > 0}
                  <span class="pricing-pill accent"
                    >{plans.trialDays}-day free trial</span
                  >
                {/if}
              </div>
              <p class="pricing-amount">
                <span>{formatPrice(yearly.unitAmount, yearly.currency)}</span>
                <small>/ year</small>
              </p>
              <p class="pricing-copy">
                Equivalent to {formatPrice(
                  Math.round(yearly.unitAmount / 12),
                  yearly.currency,
                )}/month, billed annually.
              </p>
              <a href="/auth/register?interval=year" class="btn-primary pricing-btn">
                {plans.trialDays > 0
                  ? `Start ${plans.trialDays}-day free trial`
                  : "Get started"}
              </a>
            </div>
          {/if}
        </div>
      {/if}
    </div>
  </section>

  <section class="cta-section" aria-labelledby="cta-heading">
    <div class="shell">
      <div class="cta-card">
        <h2 id="cta-heading" class="cta-title">Ready for a calmer inbox?</h2>

        <div class="cta-bottom">
          <p class="cta-copy">
            Start building your digest today. Gather your newsletters and saved
            links in one email, delivered on your schedule.
            {#if plans.configured && plans.trialDays > 0}
              Try it free for {plans.trialDays} days.
            {/if}
          </p>

          <form
            method="POST"
            action="?/claim"
            class="cta-signup"
            use:enhance={checkAddress}
          >
            <input type="hidden" name="source" value="cta" />
            <label for="cta-username" class="hidden-visually"
              >Create your Hold My Mail email address</label
            >
            <div class="signup-bar cta-signup-bar">
              <input
                id="cta-username"
                type="text"
                name="username"
                value={form?.source === "cta" ? form.username : ""}
                readonly={checking !== null}
                oninput={() => { if (form?.source === "cta") showClaimError = false; }}
                placeholder="yourname"
                autocomplete="username"
                autocapitalize="none"
                spellcheck="false"
                required
              />
              <span class="signup-domain" aria-hidden="true"
                >@inbox.holdmymail.app</span
              >
              <button disabled={checking !== null} type="submit" class="signup-submit cta-signup-submit"
                >{checking === "cta" ? "Checking…" : "Claim"}</button
              >
            </div>
            {#if showClaimError && !checking && form?.source === "cta"}
              <p class="claim-alert" role="alert">{form.error}</p>
            {/if}
          </form>
        </div>
      </div>

      <p class="cta-footnote">
        Already have a Hold My Mail address?
        <a href="/auth/login">Sign in</a>
      </p>
    </div>
  </section>
</div>

<style>
  :global(html:has(.home-page)),
  :global(body:has(.home-page)) {
    background-color: var(--surface);
    color: var(--ink);
  }

  .home-page {
    background-color: var(--surface);
    color: var(--ink);
  }

  .shell {
    margin: 0 auto;
    padding-inline: clamp(1.25rem, 4vw, 2.5rem);
    max-width: 1120px;
  }

  /* Masthead */
  .masthead {
    border-bottom: 1px solid var(--border-hairline);
    background: var(--surface);
  }

  .masthead-inner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1.5rem;
    padding-block: 1rem;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--ink);
    text-decoration: none;
  }

  .brand:hover {
    color: var(--accent);
  }

  .brand-name {
    font-size: 1.125rem;
    font-weight: 700;
    white-space: nowrap;

    @media screen and (width <= 768px) {
      display: none;
    }
  }

  .brand :global(svg) {
    width: auto;
    height: 2rem;
    color: currentColor;
  }

  .masthead-links {
    display: flex;
    align-items: center;
    gap: clamp(0.9rem, 2.2vw, 1.75rem);
    font-size: 0.94rem;
  }

  .masthead-links a {
    color: var(--ink-muted);
    text-decoration-line: none;
  }

  .masthead-links a:not(.masthead-cta):hover {
    text-decoration-line: underline;
    color: var(--ink);
  }

  .masthead-links .masthead-cta {
    transition:
      background-color 150ms ease,
      border-color 150ms ease;
    border: 1px solid var(--accent-fill);
    border-radius: var(--br-sm);
    background: var(--accent-fill);
    padding: 0.45rem 1rem;
    color: var(--on-accent);
    font-weight: 700;
  }

  .masthead-links .masthead-cta:hover {
    border-color: var(--accent-hover);
    background: var(--accent-hover);
    color: var(--on-accent);
  }

  @media (max-width: 540px) {
    .masthead-links a[href^="#"] {
      display: none;
    }
  }

  /* Hero section */
  .hero-section {
    position: relative;
    overflow: clip;
    padding-block: clamp(3rem, 7vw, 5.5rem) clamp(3rem, 6.5vw, 5rem);
  }

  .hero-pattern {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    color: light-dark(
      color-mix(in srgb, var(--ink) 4.5%, transparent),
      color-mix(in srgb, var(--ink) 7%, transparent)
    );
    pointer-events: none;
  }

  .hero-inner {
    position: relative;
    display: flex;
    flex-direction: column;
  }

  .hero-title {
    margin: 0;
    max-width: 18ch;
    color: var(--ink);
    font-weight: 700;
    font-size: clamp(2.35rem, 5.2vw, 4.25rem);
    line-height: 1.06;
    letter-spacing: -0.03em;
  }

  .hero-bottom {
    display: grid;
    grid-template-columns: 1fr;
    align-items: end;
    gap: clamp(2rem, 5vw, 4rem);
    margin-top: clamp(2.25rem, 4.5vw, 3.5rem);
  }

  @media (min-width: 820px) {
    .hero-bottom {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
    }
  }

  .hero-copy {
    max-width: 34rem;
    color: var(--ink-muted);
    font-size: clamp(1rem, 1.15vw, 1.12rem);
    line-height: 1.65;
  }

  .hero-copy p {
    margin: 0;
  }

  .hero-copy .hero-lead {
    margin-bottom: 1rem;
    color: var(--ink);
  }

  /* Bottom-right email signup bar */
  .hero-signup,
  .cta-signup {
    position: relative;
    width: 100%;
  }

  .claim-alert {
    position: absolute;
    inset-block-start: calc(100% + 0.75rem);
    inset-inline-start: 0;
    box-sizing: border-box;
    inline-size: max-content;
    max-inline-size: 100%;
    margin: 0;
    border: 1px solid var(--on-accent);
    border-radius: var(--br-sm);
    background: var(--accent-fill);
    padding: 0.3rem 0.65rem;
    color: var(--on-accent);
    font-size: 0.875rem;
    line-height: 1.25;
  }

  .signup-label {
    display: block;
    margin-bottom: 0.55rem;
    color: var(--ink-muted);
    font-size: 0.86rem;
  }

  .signup-bar {
    display: flex;
    align-items: stretch;
    transition:
      border-color 150ms ease,
      box-shadow 150ms ease;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    overflow: hidden;
  }

  .signup-bar:focus-within {
    box-shadow: 0 0 0 3px oklch(from var(--accent) l c h / 0.14);
    border-color: var(--accent-fill);
  }

  .signup-bar input {
    flex: 1;
    border: none;
    background: transparent;
    padding: 0.95rem 0.5rem 0.95rem 1rem;
    min-width: 6.5rem;
    color: var(--ink);
    font-size: 0.96rem;
  }

  .signup-bar input:focus {
    outline: none;
  }

  .signup-bar input::placeholder {
    color: #999999;
  }

  .signup-domain {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    padding-right: 0.9rem;
    color: var(--ink-subtle);
    font-size: 0.88rem;
    user-select: none;
    white-space: nowrap;
  }

  @media (max-width: 460px) {
    .signup-bar {
      flex-wrap: wrap;
    }

    .signup-submit {
      border-top: 1px solid var(--accent-fill);
      border-left: none;
      width: 100%;
    }
  }

  .signup-submit {
    flex-shrink: 0;
    transition: background-color 150ms ease;
    cursor: pointer;
    border: none;
    border-left: 1px solid var(--accent-fill);
    background: var(--accent-fill);
    padding: 0.95rem 1.45rem;
    color: var(--on-accent);
    font-weight: 700;
    font-size: 0.96rem;
    white-space: nowrap;
  }

  .signup-submit:hover {
    background: var(--accent-hover);
  }

  /* Shared primary CTA button */
  .btn-primary {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    transition:
      background-color 160ms ease,
      border-color 160ms ease,
      transform 100ms ease;
    cursor: pointer;
    border: 1px solid var(--accent-fill);
    border-radius: var(--br-sm);
    background: var(--accent-fill);
    padding: 0.85rem 1.4rem;
    color: var(--on-accent);
    font-weight: 700;
    font-size: 1rem;
    text-decoration: none;
  }

  .btn-primary:hover {
    border-color: var(--accent-hover);
    background: var(--accent-hover);
    color: var(--on-accent);
  }

  .btn-primary:active {
    transform: scale(0.99);
  }

  /* How it works banner */
  .info-banner {
    background: var(--digest-background);
    padding-block: clamp(3rem, 5.5vw, 4.5rem);
    color: var(--ink);
  }

  .info-banner h2 {
    margin: 0;
    color: var(--ink);
    font-weight: 700;
    font-size: clamp(1.65rem, 2.8vw, 2.25rem);
    line-height: 1.2;
    letter-spacing: -0.02em;
  }

  .banner-pillars {
    display: grid;
    grid-template-columns: 1fr;
    gap: 2rem;
    margin-top: clamp(1.75rem, 3.5vw, 2.5rem);
    border-top: 1px solid var(--border-strong);
    padding-top: clamp(1.5rem, 3vw, 2.25rem);
  }

  @media (min-width: 768px) {
    .banner-pillars {
      grid-template-columns: repeat(3, 1fr);
      gap: 2.5rem;
    }
  }

  .pillar-num {
    display: inline-block;
    margin-bottom: 0.55rem;
    color: var(--ink-muted);
    font-size: 0.82rem;
  }

  .pillar h3 {
    margin: 0 0 0.55rem;
    color: var(--ink);
    font-weight: 700;
    font-size: 1.18rem;
    line-height: 1.3;
  }

  .pillar p {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.95rem;
    line-height: 1.6;
  }

  .pillar mark {
    background-color: var(--accent-fill);
    color: var(--on-accent);
  }

  .pillar a {
    color: var(--ink);
    text-underline-offset: 2px;
  }

  .pillar a:hover {
    color: var(--accent-fill);
  }

  /* Screenshots Section */
  .screenshots-section {
    background: var(--surface);
    padding-block: clamp(4rem, 7vw, 6rem);
  }

  .section-header {
    margin-bottom: clamp(2.25rem, 4vw, 3.25rem);
    max-width: 42rem;
  }

  .section-header h2 {
    margin: 0;
    color: var(--ink);
    font-weight: 700;
    font-size: clamp(1.85rem, 3.2vw, 2.55rem);
    line-height: 1.16;
    letter-spacing: -0.02em;
  }

  .section-lead {
    margin: 1rem 0 0;
    color: var(--ink-muted);
    font-size: 1.05rem;
    line-height: 1.6;
  }

  .screenshots-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(1.75rem, 3vw, 2.5rem);
  }

  @media (width < 768px) {
    .screenshots-grid {
      grid-template-columns: none;
      grid-auto-flow: column;
      grid-auto-columns: 86%;
      gap: 1rem;
      overflow-x: auto;
      padding: 0.25rem;
    }
  }

  .screenshot-card {
    display: flex;
    flex-direction: column;
    margin: 0;
  }

  .screenshot-trigger {
    display: block;
    transition:
      border-color 180ms ease,
      box-shadow 180ms ease,
      transform 180ms ease;
    cursor: zoom-in;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--digest-background);
    padding: 0;
    overflow: hidden;
  }

  .screenshot-trigger:hover {
    transform: translateY(-2px);
    box-shadow: 0 14px 32px -20px rgba(0, 0, 0, 0.22);
    border-color: var(--accent-fill);
  }

  .screenshot-trigger img {
    display: block;
    width: 100%;
    height: auto;
  }

  .screenshot-card figcaption {
    padding-top: 0.95rem;
  }

  .screenshot-card h3 {
    margin: 0 0 0.3rem;
    color: var(--ink);
    font-weight: 700;
    font-size: 1.1rem;
    line-height: 1.3;
  }

  .screenshot-card p {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.94rem;
    line-height: 1.55;
  }

  /* Pricing Section */
  .pricing-section {
    border-top: 1px solid var(--border-hairline);
    background: var(--surface);
    padding-block: clamp(3.5rem, 6.5vw, 5.5rem);
  }

  .pricing-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.5rem;
    max-width: 760px;
  }

  @media (min-width: 680px) {
    .pricing-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  .pricing-card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-lg);
    background: var(--surface);
    padding: 1.75rem;
  }

  .pricing-card.featured {
    border-width: 2px;
    border-color: var(--accent-fill);
  }

  .pricing-card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  .pricing-card h3 {
    margin: 0;
    color: var(--ink);
    font-weight: 700;
    font-size: 1.2rem;
  }

  .pricing-pill {
    border-radius: 999px;
    background: var(--digest-background);
    padding: 0.2rem 0.65rem;
    color: var(--ink-muted);
    font-weight: 600;
    font-size: 0.78rem;
    white-space: nowrap;
  }

  .pricing-pill.accent {
    background: var(--accent-fill);
    color: var(--on-accent);
  }

  .pricing-amount {
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    margin: 0 0 0.65rem;
    color: var(--ink);
  }

  .pricing-amount span {
    font-weight: 700;
    font-size: 2.25rem;
    line-height: 1;
    letter-spacing: -0.02em;
  }

  .pricing-amount small {
    color: var(--ink-subtle);
    font-size: 0.95rem;
  }

  .pricing-copy {
    flex: 1;
    margin: 0 0 1.5rem;
    color: var(--ink-muted);
    font-size: 0.94rem;
    line-height: 1.55;
  }

  .pricing-btn {
    box-sizing: border-box;
    width: 100%;
  }

  .pricing-btn-secondary {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    transition:
      border-color 160ms ease,
      background-color 160ms ease;
    border: 1px solid var(--border-strong);
    border-radius: var(--br-sm);
    background: var(--surface);
    padding: 0.85rem 1.4rem;
    color: var(--ink);
    font-weight: 700;
    font-size: 1rem;
    text-decoration: none;
  }

  .pricing-btn-secondary:hover {
    border-color: var(--ink);
    background: var(--digest-background);
  }

  /* Bottom CTA Section */
  .cta-section {
    background: var(--surface);
    padding-block: clamp(1rem, 2.5vw, 2rem) clamp(4rem, 7vw, 6rem);
  }

  .cta-card {
    border-radius: var(--br-xl);
    background: var(--accent-fill);
    padding-block: clamp(1.25rem, 2.75vw, 2.125rem);
    padding-inline: clamp(1.5rem, 4vw, 3.25rem);
    color: var(--on-accent);
  }

  .cta-title {
    margin: 0;
    max-width: 14ch;
    color: var(--on-accent);
    font-weight: 700;
    font-size: clamp(2.25rem, 5vw, 4rem);
    line-height: 1.06;
    letter-spacing: -0.03em;
    text-wrap: balance;
  }

  .cta-bottom {
    display: grid;
    grid-template-columns: 1fr;
    align-items: center;
    gap: clamp(1.75rem, 4vw, 3.5rem);
    margin-top: clamp(1.25rem, 2.5vw, 2rem);
  }

  @media (min-width: 900px) {
    .cta-bottom {
      grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
    }
  }

  .cta-copy {
    margin: 0;
    max-width: 30rem;
    color: rgba(20, 20, 20, 0.9);
    font-size: clamp(0.95rem, 1.1vw, 1.05rem);
    line-height: 1.6;
  }

  .cta-signup-bar {
    color-scheme: light;
    background: #fff;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
    border-color: rgba(20, 20, 20, 0.2);
  }

  .cta-signup-bar:focus-within {
    box-shadow: 0 0 0 3px rgba(20, 20, 20, 0.28);
    border-color: var(--on-accent);
  }

  .cta-signup-bar input {
    min-width: 5.5rem;
    color: #141414;
  }

  .cta-signup-bar input::placeholder,
  .cta-signup-bar .signup-domain {
    color: #595959;
  }

  .cta-signup-submit {
    border-left-color: #000;
    background: #000;
    color: #fff;
  }

  .cta-signup-submit:hover {
    border-color: #2e2e2e;
    background: #2e2e2e;
    color: #ffffff;
  }

  @media (max-width: 460px) {
    .cta-signup-submit {
      border-top: 1px solid #000;
      border-left: none;
    }
  }

  .cta-footnote {
    margin: 1.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.88rem;
    text-align: center;
  }

  .cta-footnote a {
    color: var(--ink);
    font-weight: 500;
    text-decoration-thickness: 1px;
    text-underline-offset: 4px;
  }

  .cta-footnote a:hover {
    color: var(--accent-fill);
  }

  /* Screenshot Lightbox */
  :global(body):has(.lightbox[open]) {
    overflow: hidden;
  }

  .lightbox {
    margin: 0;
    border: 0;
    background: transparent;
    color: var(--ink);
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
  }

  .lightbox[open] {
    display: flex;
    position: fixed;
    justify-content: center;
    align-items: center;
    z-index: 60;
    inset: 0;
    padding: clamp(1rem, 3vw, 2rem);
  }

  .lightbox-backdrop {
    position: fixed;
    backdrop-filter: blur(3px);
    cursor: pointer;
    inset: 0;
    border: none;
    background: rgba(16, 16, 16, 0.72);
  }

  .lightbox-dialog {
    display: flex;
    position: relative;
    flex-direction: column;
    z-index: 1;
    box-shadow: 0 28px 64px rgba(0, 0, 0, 0.35);
    border-radius: var(--br-xl);
    background: var(--surface);
    width: 100%;
    max-width: 1040px;
    max-height: 90vh;
    overflow: hidden;
  }

  .lightbox-bar {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1.25rem;
    border-bottom: 1px solid var(--border-hairline);
    padding: 1rem 1.25rem;
  }

  .lightbox-title {
    margin: 0;
    color: var(--ink);
    font-weight: 700;
    font-size: 1.05rem;
  }

  .lightbox-caption {
    margin: 0.2rem 0 0;
    color: var(--ink-muted);
    font-size: 0.88rem;
  }

  .lightbox-close {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    cursor: pointer;
    border: 1px solid var(--accent-fill);
    border-radius: var(--br-circle);
    background: var(--accent-fill);
    padding: 0;
    width: 2.25rem;
    height: 2.25rem;
    color: var(--on-accent);
  }

  .lightbox-close:hover {
    border-color: var(--accent-hover);
    background: var(--accent-hover);
  }

  .lightbox-media {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    background: var(--digest-background);
  }

  .lightbox-slide {
    flex: 0 0 100%;
    box-sizing: border-box;
    padding: 1rem;
    scroll-snap-align: start;
  }

  .lightbox-controls {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 1rem;
    padding: 0.5rem;
    border-top: 1px solid var(--border-hairline);
    font-variant-numeric: tabular-nums;
  }

  .lightbox-controls button {
    min-width: 44px;
    min-height: 44px;
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-sm);
    background: var(--surface);
    color: var(--ink);
    cursor: pointer;
  }

  .lightbox-media img {
    display: block;
    margin: 0 auto;
    border-radius: var(--br-sm);
    max-width: 100%;
    height: auto;
  }

  @media (width < 768px) {
    .gallery-screenshot {
      display: flex;
      align-items: center;
      justify-content: center;
      aspect-ratio: 1;
      background: var(--digest-background);
    }

    .gallery-screenshot img {
      /* The 4:3 mobile assets center a 390 × 844 app viewport. */
      width: 36%;
      aspect-ratio: 390 / 844;
      object-fit: cover;
      border-radius: 10% / 4.6%;
      box-shadow:
        0 0 0 3px #232428,
        0 0 0 4px #77797e,
        0 4px 8px rgb(0 0 0 / 22%);
    }
  }
</style>
