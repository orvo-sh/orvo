<script lang="ts">
  /** The picture people see when they share a link. Pages with their own cover set that instead. */
  const src = 'https://orvo.sh/orvo-social.jpg';
  const alt = "Make sense of production. Orvo's crayon ribbon and a waving hand on powder blue.";
</script>

<svelte:head>
  <meta property="og:image" content={src} />
  <meta property="og:image:alt" content={alt} />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content={src} />
  <meta name="twitter:image:alt" content={alt} />
</svelte:head>
