<script lang="ts">
  import DemoEmailPage from "$lib/components/DemoEmailPage.svelte";

  let { shallow = false }: { shallow?: boolean } = $props();
</script>

<DemoEmailPage
  path="/inbox/hold-my-link"
  title="Save links from anywhere"
  description="A quick guide to saving links from anywhere with Hold My Mail."
  {shallow}
>
  <p>Howdy!</p>

  <p>
    As part of your Hold My Mail subscription, you get access to the <a
      href="https://chromewebstore.google.com/detail/hold-my-link/afnocnphhpklmalefkmocoofjpkmfdca?authuser=0&hl=en"
      target="_blank"
      rel="noopener noreferrer"
      >Hold My Link Chrome extension
    </a>. This allows you to save links from anywhere to your account, and read
    them later.
  </p>

  <p>
    Just install the extension (currently only available for Chrome) and click
    the extension icon whenever you want to save a link to your account.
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
</DemoEmailPage>

<style>
  img {
    border: 1px solid var(--border-hairline);
  }
</style>
