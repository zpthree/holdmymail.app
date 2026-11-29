<script lang="ts">
  import SEO from "$lib/components/SEO.svelte";
  import Header from "$lib/components/Header.svelte";
  import Footer from "$lib/components/Footer.svelte";
</script>

<SEO
  path="/privacy"
  data={{
    meta_title: "Privacy Policy",
    meta_description:
      "Privacy policy for Hold My Mail — how I collect, use, and protect your data.",
  }}
/>

<Header />

<main class="legal-page">
  <div class="privacy">
    <h1>Privacy Policy</h1>
    <p class="updated">Last updated: August 20, 2026</p>

    <section>
      <h2>Introduction</h2>
      <p>
        Hold My Mail is my personal project. This Privacy Policy explains how I
        collect, use, and protect information when you use holdmymail.app and
        related services.
      </p>
    </section>

    <section>
      <h2>Information I Collect</h2>

      <h3>Account Information</h3>
      <p>
        When you create an account, I collect your email address, username, and
        password. Your password is securely encrypted and is never stored in
        plain text.
      </p>

      <h3>Email Data</h3>
      <p>
        When emails are sent to your @inbox.holdmymail.app address, I receive
        and store the full email content including sender information, subject,
        message body, and any metadata. That is the core of the service —
        holding your emails until you're ready to view them.
      </p>

      <h3>Saved Links</h3>
      <p>
        When you save links via the website or Chrome extension, I store the
        URL, page title, description, and publicly available Open Graph metadata
        (images, site name) fetched from the linked page.
      </p>

      <h3>Usage Data</h3>
      <p>
        I do not use analytics, advertising pixels, or other tracking tools. I
        do not collect browsing statistics, referral sources, or similar usage
        analytics.
      </p>
    </section>

    <section>
      <h2>How I Use Your Information</h2>
      <ul>
        <li>To provide and maintain Hold My Mail</li>
        <li>
          To receive, store, and deliver your emails on your preferred schedule
        </li>
        <li>To generate and send digest emails to your delivery address</li>
        <li>To save and organize your bookmarked links</li>
        <li>To authenticate your account and keep it secure</li>
      </ul>
    </section>

    <section>
      <h2>Data Storage</h2>
      <p>
        Hold My Mail is self-hosted on my own infrastructure. Your data is
        stored in a MongoDB database that I operate. Email delivery is handled
        through
        <a
          href="https://postmarkapp.com"
          target="_blank"
          rel="noopener noreferrer">Postmark</a
        >. I do not sell, rent, or share your personal data with any third
        parties for marketing purposes.
      </p>
    </section>

    <section>
      <h2>Authentication &amp; Security</h2>
      <p>
        I use token-based authentication. Session credentials are stored in
        first-party cookies with a 30-day expiration and are scoped to this
        site. All API communication occurs over HTTPS.
      </p>
    </section>

    <section>
      <h2>Data Retention</h2>
      <p>
        Your emails, links, and account data are retained for as long as your
        account is active. When you delete an email, link, or sender, the data
        is permanently removed. If you delete your account, all associated data
        is permanently deleted.
      </p>
    </section>

    <section>
      <h2>Your Rights</h2>
      <p>You have the right to:</p>
      <ul>
        <li>Access all data associated with your account</li>
        <li>Delete individual emails, links, or senders at any time</li>
        <li>Delete your entire account and all associated data</li>
        <li>Export your data by viewing it through the app or API</li>
        <li>Update your email address, password, and delivery preferences</li>
      </ul>
    </section>

    <section>
      <h2>Cookies</h2>
      <p>
        Hold My Mail uses first-party cookies for authentication and session
        management only. I do not use analytics, advertising, or other tracking
        cookies.
      </p>
    </section>

    <section>
      <h2>Third-Party Services</h2>
      <p>
        The site and database run on infrastructure I host myself. The only
        third-party service I use to operate Hold My Mail is:
      </p>
      <ul>
        <li>
          <strong>Postmark</strong> — inbound email receiving and outbound digest
          delivery
        </li>
      </ul>
      <p>
        Postmark has its own privacy policy governing how it handles email data
        in transit.
      </p>
    </section>

    <section>
      <h2>Children's Privacy</h2>
      <p>
        Hold My Mail is not intended for use by children under the age of 13. I
        do not knowingly collect personal information from children.
      </p>
    </section>

    <section>
      <h2>Changes to This Policy</h2>
      <p>
        I may update this Privacy Policy from time to time. I will note
        material changes by posting the updated policy on this page with a
        revised "Last updated" date.
      </p>
    </section>

    <section>
      <h2>Contact</h2>
      <p>
        If you have any questions about this Privacy Policy, please contact me
        at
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

  ul {
    margin: 0 0 0.85rem;
    padding-left: 1.25rem;
    color: var(--ink-muted);
    font-size: 0.96rem;
  }

  li {
    margin-bottom: 0.35rem;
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
