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
      "Privacy policy for Hold My Mail — how the service handles your data.",
  }}
/>

<Header />

<main class="legal-page">
  <div class="privacy">
    <h1>Privacy Policy</h1>
    <p class="updated">Last updated: November 30, 2026</p>

    <section>
      <h2>Introduction</h2>
      <p>
        This policy explains what happens to your data when you use
        holdmymail.app and its related services.
      </p>
    </section>

    <section>
      <h2>Information the Service Collects</h2>

      <h3>Account Information</h3>
      <p>
        When you create an account, you provide an email address, username,
        and password. Hold My Mail stores a hash of your password.
      </p>

      <h3>Email Data</h3>
      <p>
        When someone sends mail to your @inbox.holdmymail.app address, Hold My
        Mail stores the full message, including the sender, subject, body, and
        metadata, so you can read it later.
      </p>

      <h3>Saved Links</h3>
      <p>
        When you save a link, Hold My Mail stores its URL, title, and
        description. It also retrieves public Open Graph metadata from the
        linked page, such as an image or site name. For details about tab
        access, markings, and screenshots, see the <a href="/chrome-extension-
        privacy">Hold My Link privacy policy</a>.
      </p>

      <h3>Usage Data</h3>
      <p>
        You can use Hold My Mail without analytics, advertising pixels, or
        other tracking tools. The service does not collect browsing statistics
        or referral sources.
      </p>
    </section>

    <section>
      <h2>How the Service Uses Your Information</h2>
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
        Your data is stored in a MongoDB database on my own infrastructure. Email delivery is handled
        through
        <a
          href="https://postmarkapp.com"
          target="_blank"
          rel="noopener noreferrer">Postmark</a
        >. Your personal data is never sold, rented, or shared with third
        parties for marketing purposes.
      </p>
    </section>

    <section>
      <h2>Authentication &amp; Security</h2>
      <p>
        Your account uses token-based authentication. Session credentials are stored in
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
        management only. The site uses no analytics, advertising, or tracking cookies.
      </p>
    </section>

    <section>
      <h2>Third-Party Services</h2>
      <p>
        Postmark receives incoming email and delivers your digests. Its privacy
        policy governs how it handles your email data in transit.
      </p>
      <p>
        When you start a subscription, Hold My Mail sends your email address,
        username, and account ID to Stripe to set up and manage billing.
      </p>
    </section>

    <section>
      <h2>Children's Privacy</h2>
      <p>
        Hold My Mail is intended for people aged 13 and older. The service
        does not knowingly collect personal information from children.
      </p>
    </section>

    <section>
      <h2>Changes to This Policy</h2>
      <p>
        You can find the current policy here. Material changes will appear on
        this page with a revised “Last updated” date.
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
