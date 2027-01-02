<script lang="ts">
  import SocialImage from '$lib/social-image.svelte';
  import { Button } from '@repo/components/ui/button';
  import * as Card from '@repo/components/ui/card';

  let { data } = $props();
</script>

<svelte:head>
  <title>{data.seoTitle} · Orvo docs</title>
  <meta name="description" content={data.description} />
  <meta property="og:title" content={data.seoTitle} />
  <meta property="og:description" content={data.description} />
  <meta property="og:url" content={data.canonicalUrl} />
  <meta property="og:type" content="article" />
  <link rel="canonical" href={data.canonicalUrl} />
  <link rel="alternate" type="text/markdown" href={data.canonicalUrl + '.md'} />
</svelte:head>

<SocialImage />

<article class="docs-content prose max-w-4xl px-3 [&_h1,&_h2,&_h3,&_h4,&_h5]:font-medium">
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- rendered from checked-in Markdown -->
  {@html data.content}
</article>

{#if data.previous || data.next}
  <section class="mt-16 border-t pt-10">
    <div class="mb-5 space-y-2">
      <p class="text-muted-foreground text-sm">Keep reading</p>
      <h2 class="text-2xl font-medium">Adjacent docs</h2>
    </div>

    <div class="grid gap-4 md:grid-cols-2">
      {#if data.previous}
        <Card.Root class="rounded-2xl">
          <Card.Header class="space-y-3">
            <p class="text-muted-foreground text-sm">Previous doc</p>
            <div class="space-y-2">
              <Card.Title>{data.previous.title}</Card.Title>
            </div>
          </Card.Header>
          <Card.Content>
            <Button href={data.previous.href} variant="outline">Read {data.previous.title}</Button>
          </Card.Content>
        </Card.Root>
      {/if}

      {#if data.next}
        <Card.Root class="rounded-2xl">
          <Card.Header class="space-y-3">
            <p class="text-muted-foreground text-sm">Next doc</p>
            <div class="space-y-2">
              <Card.Title>{data.next.title}</Card.Title>
            </div>
          </Card.Header>
          <Card.Content>
            <Button variant="ink" href={data.next.href}>Read {data.next.title}</Button>
          </Card.Content>
        </Card.Root>
      {/if}
    </div>
  </section>
{/if}

<style>
  :global(.docs-content .callout) {
    margin-bottom: 1.5rem;
    display: flex;
    gap: 0.75rem;
    border: 1px solid color-mix(in oklab, var(--color-border) 100%, transparent);
    border-radius: 0.75rem;
    padding: 0.75rem 1rem;
  }

  :global(.docs-content .callout-content p) {
    margin: 0;
  }

  :global(.docs-content .callout-content code) {
    border: 0;
    background: transparent;
    padding: 0;
    box-shadow: none;
  }

  :global(.docs-content .callout-info) {
    border-color: color-mix(in oklab, var(--color-blue-500) 20%, transparent);
    background: color-mix(in oklab, var(--color-blue-500) 8%, white);
    color: color-mix(in oklab, var(--color-blue-950) 85%, transparent);
  }

  :global(.docs-content .callout-icon) {
    margin-top: 0.125rem;
    display: inline-flex;
    width: 1.25rem;
    height: 1.25rem;
    flex-shrink: 0;
    color: color-mix(in oklab, var(--color-blue-700) 80%, transparent);
  }

  :global(.docs-content .callout-icon svg) {
    width: 1.25rem;
    height: 1.25rem;
  }
</style>
