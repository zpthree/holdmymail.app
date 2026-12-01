<script lang="ts">
  import Header from "$lib/components/Header.svelte";
  import Footer from "$lib/components/Footer.svelte";
  import SEO from "$lib/components/SEO.svelte";
</script>

<SEO
  path="/chrome-extension-privacy"
  data={{
    meta_title: "Hold My Link Privacy Policy",
    meta_description:
      "Privacy policy for the Hold My Link Chrome extension — how the extension handles your data.",
  }}
/>

<Header />

<main class="legal-page">
  <div class="privacy">
    <h1>Hold My Link Privacy Policy</h1>
    <p class="updated">Last updated: November 30, 2026</p>

    <section>
      <h2>Overview</h2>
      <p>
        Hold My Link is a Chrome extension that lets you quickly save web links
        to your Hold My Mail account. This policy explains what stays in your browser and
        what the extension sends to your account.
      </p>
    </section>

    <section>
      <h2>Data the Extension Handles</h2>

      <h3>Links and browsing activity</h3>
      <p>The extension reads tab URLs and compares them locally with your saved
        links to show a toolbar badge and restore saved markings when you revisit
        a page. Opening the popup fills in the current URL and page title.
        Saving sends the URL, title, optional notes and tags, and your feed
        visibility choice to the Hold My Mail API over HTTPS.</p>
      <h3>Markings and screenshots</h3>
      <p>When you place a marking, the extension records its position and the
        selected element’s location in the page structure in the link fragment.
        It captures the entire visible tab, including content outside a marked
        area. You can preview or remove the screenshot before saving. Saving a
        marked link uploads the screenshot to your account.</p>
      <h3>Authentication and storage</h3>
      <p>Hold My Mail provides the extension with a token and account ID at
        sign-in. The extension stores these in Chrome extension storage and
        uses the token to authenticate API requests. It also caches saved URLs
        and marking locations locally. Submitted links and screenshots are
        stored by Hold My Mail in your account.</p>
    </section>
    <section>
      <h2>Public feed</h2>
      <p>The save form shows whether a link will be visible on your public feed.
        You can change this before saving. Public links can expose the URL,
        marking location, title, description and tags to feed readers.
        Anyone who opens a public link’s share page can see its saved
        screenshot. Private link screenshots are available in your account’s
        link detail view.</p>
    </section>
    <section>
      <h2>Permissions</h2>
      <p>Tab access lets the extension update saved-link badges and recognize
        its sign-in tab. Active-tab and scripting access let you mark the
        current page and capture its visible contents. A content script runs on
        HTTP and HTTPS pages to restore saved markings. Storage keeps your
        session and saved-link cache. Access to api.holdmymail.app lets the
        extension retrieve and save your account data.</p>
    </section>
    <section>
      <h2>Data Deletion</h2>
      <p>
        When you uninstall the Hold My Link extension, all data stored in your
        browser (authentication tokens and user IDs) is automatically deleted by
        Chrome. Links you've already saved to your Hold My Mail account remain
        available in your account.
      </p>
    </section>

    <section>
      <h2>Security</h2>
      <p>
        All communication between the extension and the Hold My Mail API occurs
        over HTTPS. Your authentication token is securely stored in your
        browser's local storage and is never transmitted to any party except the
        Hold My Mail API.
      </p>
    </section>

    <section>
      <h2>Changes to This Policy</h2>
      <p>
        You can find changes to this policy here, along with the updated date.
        By continuing to use the extension after a change, you accept the
        updated policy.
      </p>
    </section>

    <section>
      <h2>Contact</h2>
      <p>
        If you have any questions about this privacy policy or the Hold My Link
        extension, please contact me at
        <a href="mailto:zach@zachpatrick.com">zach@zachpatrick.com</a>.
      </p>
    </section>
  </div>
</main>

<Footer />

<style>
  .legal-page {
    flex: 1;
  }

  .privacy {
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
    border-bottom: 1px solid var(--border-hairline);
    padding-bottom: 1.25rem;
    color: var(--ink-subtle);
    font-size: var(--fs-sm);
  }

  section {
    margin-bottom: 2rem;
  }

  h2 {
    margin: 0 0 0.55rem;
    font-weight: 700;
    font-size: 1.18rem;
  }

  h3 {
    margin: 1.15rem 0 0.3rem;
    font-weight: 600;
    font-size: 1rem;
  }

  p {
    margin: 0 0 0.85rem;
    color: var(--ink-muted);
    font-size: 0.96rem;
  }

  a {
    color: var(--accent);
    font-weight: 500;
    text-underline-offset: 2px;

    &:hover {
      color: var(--ink);
    }
  }
</style>
