<script lang="ts">
  import DemoEmailPage from "$lib/components/DemoEmailPage.svelte";

  let { shallow = false }: { shallow?: boolean } = $props();
</script>

<DemoEmailPage
  path="/inbox/decluttering-your-inbox"
  title="Decluttering your inbox"
  description="A quick guide to reducing inbox clutter with Hold My Mail."
  {shallow}
>
  <figure style="margin: 1rem 0;">
    <img
      src="https://meedyuh.zachpatrick.com/messy-desk.webp"
      width="100%"
      height="auto"
      alt="Decluttering your inbox"
    />
  </figure>

  <p>Hey there!</p>

  <p>
    I built Hold My Mail because I was tired of my inbox constantly being
    cluttered with newsletters and promotions that I didn't have time to read.
  </p>

  <p>
    I like being able to check my inbox and only seeing mail that needs my
    immediate attention. And newsletters never come when I'm ready to read them,
    so I usually end up archiving them and forgetting about them.
  </p>

  <p>
    Hold My Mail is a tool that solves this problem by collecting newsletters,
    promotions, and other non-urgent emails and delivering them to my inbox on
    <strong>my schedule</strong>.
  </p>

  <p>
    So instead of several newsletters throughout the week, I set things up to
    receive one digest every week!
  </p>

  <p>
    If you're interested in trying it out, you can get started for free by
    clicking the button below.
  </p>
  <div class="cta">
    <a href="/auth/register" class="btn-get-started btn btn-accent"
      >Get started for free</a
    >
  </div>
</DemoEmailPage>
