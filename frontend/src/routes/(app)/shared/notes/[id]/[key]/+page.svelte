<script lang="ts">
  import LinkDetailLayout from "$lib/components/LinkDetailLayout.svelte";
  import ShareButton from "$lib/components/ShareButton.svelte";
  import NoteMarkdown from "$lib/components/NoteMarkdown.svelte";

  let { data } = $props();

  function formatDate(ts: number) {
    return new Date(ts).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }
</script>

<svelte:head>
  <title>{data.title} — Hold My Mail</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<article class="shared-note">
  <LinkDetailLayout>
    {#snippet actions()}
      <ShareButton path={data.path} title={data.title} label="Share note" />
    {/snippet}

    <header>
      <h1>{data.title}</h1>
      <div class="meta">
        <span class="source-pill">{data.source.toUpperCase()}</span>
        <span class="date">{formatDate(data.createdAt)}</span>
      </div>
    </header>

    <NoteMarkdown body={data.body} title={data.title} />
  </LinkDetailLayout>
</article>

<style>
  .shared-note {
    margin: 0 auto;
    padding: clamp(1.5rem, 4vw, 2.5rem) clamp(1.25rem, 4vw, 2rem) 3.5rem;
    max-width: var(--container-width);
  }

  header {
    margin-bottom: 1.5rem;
  }

  h1 {
    margin: 0 0 0.65rem;
    font-weight: 700;
    font-size: var(--fs-xl);
    line-height: 1.18;
    letter-spacing: -0.025em;
    color: var(--ink);
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem 0.9rem;
    font-size: var(--fs-sm);
    color: var(--ink-subtle);
  }

  .source-pill {
    border: 1px solid var(--border-hairline);
    border-radius: var(--br-full);
    background: var(--surface-subtle);
    padding: 0.05rem 0.55rem;
    font-weight: 600;
    font-size: var(--fs-xs);
    color: var(--ink-subtle);
  }
</style>
