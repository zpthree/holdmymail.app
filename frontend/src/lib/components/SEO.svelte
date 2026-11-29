<script>
  import { unreadCount } from "$lib/stores/inbox";

  export let path = "/",
    data;
  const fallbackImage = "https://holdmymail.app/share-links.png";
  const brand = "Hold My Mail";
  const fallbackImageAlt = "Hold My Mail wordmark in black on yellow";
  $: title = data.meta_title ? `${data.meta_title} - ${brand}` : brand;
  $: url = `https://holdmymail.app${path}`;
  $: image = data.meta_image?.url || fallbackImage;
  $: imageAlt = image === fallbackImage ? fallbackImageAlt : data.meta_image?.alt;
</script>

<svelte:head>
  <title>{$unreadCount > 0 ? `(${$unreadCount}) ` : ""}{title}</title>
  <meta name="description" content={data.meta_description} />
  <link rel="canonical" href={url} />

  <!-- Facebook Meta Tags -->
  <meta property="og:url" content={url} />
  <meta property="og:site_name" content={brand} />
  <meta property="og:type" content="website" />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={data.meta_description} />
  <meta property="og:image" content={image} />

  {#if image === fallbackImage}
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
  {/if}
  {#if imageAlt}
    <meta property="og:image:alt" content={imageAlt} />
  {/if}

  <!-- Twitter Meta Tags -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:domain" content="holdmymail.app" />
  <meta name="twitter:url" content={url} />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content={data.meta_description} />
  <meta name="twitter:image" content={image} />

  {#if imageAlt}
    <meta name="twitter:image:alt" content={imageAlt} />
  {/if}

  <slot />
</svelte:head>
