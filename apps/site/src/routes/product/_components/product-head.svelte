<script lang="ts">
  import type { ProductSlug } from '$lib/products';
  import SocialImage from '$lib/social-image.svelte';

  let { slug, title, description }: { slug: ProductSlug; title: string; description: string } =
    $props();
  const url = $derived(`https://orvo.sh/product/${slug}`);
</script>

<svelte:head>
  <title>{title} · Orvo</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={url} />
  <meta property="og:type" content="website" />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={url} />
  <meta property="og:site_name" content="Orvo" />
</svelte:head>

<SocialImage />
