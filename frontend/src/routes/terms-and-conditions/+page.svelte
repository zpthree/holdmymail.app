<script lang="ts">
  import SEO from "$lib/components/SEO.svelte";
  import Header from "$lib/components/Header.svelte";
  import Footer from "$lib/components/Footer.svelte";
</script>

<SEO
  path="/terms-and-conditions"
  data={{
    meta_title: "Terms and Conditions",
    meta_description:
      "The terms you agree to when you use Hold My Mail.",
  }}
/>

<Header />

<main class="legal-page">
  <div class="terms">
    <h1>Terms and Conditions</h1>
    <p class="updated">Last updated: November 29, 2026</p>

    <section>
      <h2>Agreement to Terms</h2>
      <p>
        By using Hold My Mail at holdmymail.app, you agree to these terms. If
        you disagree, please stop using the service.
      </p>
    </section>

    <section>
      <h2>Using the Service</h2>
      <p>
        You’re welcome to copy, modify, and share the
        <a href="https://github.com/zpthree/holdmymail.app">Hold My Mail source code</a>
        or run your own instance.
      </p>
      <p>
        When you use the hosted service at holdmymail.app, you agree to use it
        for personal, non-commercial purposes and to follow the acceptable use
        policy below.
      </p>
    </section>

    <section>
      <h2>Account Registration</h2>
      <p>
        To use Hold My Mail, you must create an account with an email address.
        You are responsible for maintaining the confidentiality of your account
        credentials and password. You agree to accept responsibility for all
        activities that occur under your account. You must notify me immediately
        of any unauthorized use of your account.
      </p>
    </section>

    <section>
      <h2>Email Address Usage</h2>
      <p>
        Your Hold My Mail email address (@inbox.holdmymail.app) is for your
        personal use only. You agree not to:
      </p>
      <ul>
        <li>Share your email address with others for malicious purposes</li>
        <li>Use it for illegal activities or to violate laws</li>
        <li>Use it to send spam or unsolicited communications</li>
        <li>Use it in violation of any third-party rights</li>
      </ul>
    </section>

    <section>
      <h2>Disclaimer of Warranties</h2>
      <p>
        You understand that Hold My Mail is provided “as is,” without express
        or implied warranties, including warranties of merchantability,
        fitness for a particular purpose, or non-infringement.
      </p>
    </section>

    <section>
      <h2>Limitations of Liability</h2>
      <p>
        To the extent permitted by law, you agree not to hold me liable for
        damages arising from your use of Hold My Mail or your inability to use
        it. This includes lost data, lost profits, and business interruption,
        even if you told me the damage was possible.
      </p>
    </section>

    <section>
      <h2>Accuracy of Materials</h2>
      <p>
        You understand that information on the site may contain errors, be
        incomplete, or fall out of date. The site may change at any time
        without notice.
      </p>
    </section>

    <section>
      <h2>Links</h2>
      <p>
        You follow links to other sites at your own risk. A link does not
        imply endorsement, and you understand that the content of those sites
        is outside my responsibility.
      </p>
    </section>

    <section>
      <h2>Modifications</h2>
      <p>
        These terms may change at any time without notice. If you continue
        using Hold My Mail after a change, you agree to the updated terms.
      </p>
    </section>

    <section>
      <h2>Governing Law</h2>
      <p>
        These terms and conditions are governed by and construed in accordance
        with the laws of the United States, and you irrevocably submit to the
        exclusive jurisdiction of the courts in that location.
      </p>
    </section>

    <section>
      <h2>Acceptable Use Policy</h2>
      <p>You agree not to use Hold My Mail:</p>
      <ul>
        <li>To harass, threaten, or abuse others</li>
        <li>To send unsolicited email or spam</li>
        <li>To engage in any illegal activity</li>
        <li>To violate the rights of any person or entity</li>
        <li>
          To interfere with the operation of the website or other users' access
        </li>
        <li>To upload viruses or malicious code</li>
        <li>To attempt unauthorized access to the service or anyone else’s account</li>
      </ul>
      <p>
        Violation of this policy may result in immediate termination of your
        account without refund.
      </p>
    </section>

    <section>
      <h2>Termination</h2>
      <p>
        You understand that your account and access to the hosted service may
        be terminated at any time, for any reason, with or without notice. If
        that happens, your access ends immediately and all data associated
        with your account is permanently deleted.
      </p>
    </section>

    <section>
      <h2>Service Availability</h2>
      <p>
        Hold My Mail runs on my own infrastructure. You understand that
        there’s no uptime guarantee or service-level agreement. Maintenance,
        outages, or time away can interrupt access or delay mail. The service
        may change or go offline at any time.
      </p>
      <p>
        Please keep another copy of important mail. You agree that the limits
        on liability above apply to downtime, delayed delivery, and data loss.
      </p>
    </section>

    <section>
      <h2>Contact for Legal Inquiries</h2>
      <p>
        If you have any questions about these Terms and Conditions, please
        contact me at <a href="mailto:zach@zachpatrick.com"
          >zach@zachpatrick.com</a
        >.
      </p>
    </section>
  </div>
</main>

<Footer />

<style>
  .legal-page {
    flex: 1;
  }

  .terms {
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
