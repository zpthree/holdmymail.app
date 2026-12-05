<script lang="ts">
  import DemoEmailPage from "$lib/components/DemoEmailPage.svelte";

  let { shallow = false }: { shallow?: boolean } = $props();
</script>

<DemoEmailPage
  path="/inbox/screenshots-from-the-app"
  title="Screenshots from the app"
  description="A quick look at screenshots from the Hold My Mail app."
  {shallow}
>
  <p>Howdy!</p>

  <p>
    Here are a few screenshots from the Hold My Mail app to give you an idea of
    what you can expect.
  </p>

  <div>
    <img
      src="https://meedyuh.zachpatrick.com/hmm-digests-listings.webp"
      alt="Screenshot of the digest listings"
      width="100%"
      height="auto"
    />
  </div>

  <div>
    <img
      src="https://meedyuh.zachpatrick.com/hmm-single-digest.webp"
      alt="Screenshot of a single digest"
      width="100%"
      height="auto"
    />
  </div>

  <div>
    <img
      src="https://meedyuh.zachpatrick.com/hmm-links-listings.webp"
      alt="Screenshot of the linkgs listings"
      width="100%"
      height="auto"
    />
  </div>

  <div>
    <img
      src="https://meedyuh.zachpatrick.com/hmm-single-link.webp"
      alt="Screenshot of a single link"
      width="100%"
      height="auto"
    />
  </div>

  <div>
    <img
      src="https://meedyuh.zachpatrick.com/hmm-single-source.webp"
      alt="Screenshot of a single source"
      width="100%"
      height="auto"
    />
  </div>

  <div class="cta" style="margin-bottom: 1rem;">
    <a href="/auth/register" class="btn-get-started btn btn-accent"
      >Get started for free</a
    >
  </div>
</DemoEmailPage>

<style>
  img {
    margin-bottom: 1rem;
    border: 1px solid var(--border-hairline);
  }
</style>
