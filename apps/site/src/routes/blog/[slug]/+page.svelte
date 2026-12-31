<script lang="ts">
  /* eslint-disable svelte/no-navigation-without-resolve -- category links append a query string to resolve('/blog') */
  import { resolve } from '$app/paths';
  import DecieAvatar from '$lib/assets/decie-avatar.jpg';
  import { IconChevronDown, IconChevronLeft } from '@tabler/icons-svelte';
  import CtaSection from '../../(home)/_components/cta-section.svelte';
  import BlogToc from '../_components/blog-toc.svelte';
  import SidebarCta from '../_components/sidebar-cta.svelte';

  let { data } = $props();
  const articleJsonLd = $derived(
    JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      mainEntityOfPage: data.canonicalUrl,
      headline: data.title,
      description: data.description,
      datePublished: data.date,
      author: {
        '@type': data.author === 'Orvo team' ? 'Organization' : 'Person',
        name: data.author
      },
      publisher: { '@type': 'Organization', name: 'Orvo', url: 'https://orvo.sh' },
      image: data.cover ? new URL(data.cover.src, data.canonicalUrl).href : undefined
    }).replace(/</g, '\\u003c')
  );
  let activeHeading = $state<string | undefined>(undefined);
  let articleElement = $state<HTMLElement | null>(null);

  $effect(() => {
    const article = articleElement;
    if (!article || !data.toc.length) return;

    const headings = data.toc
      .map(({ id }) => document.getElementById(id))
      .filter((element): element is HTMLElement => !!element && article.contains(element));

    let frame = 0;
    const update = () => {
      frame = 0;
      const current = headings.findLast((heading) => heading.getBoundingClientRect().top <= 144);
      activeHeading = current?.id;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  });
</script>

<svelte:head>
  <title>{data.title} · Orvo Blog</title>
  <meta name="description" content={data.description} />
  <link rel="canonical" href={data.canonicalUrl} />
  <meta property="og:type" content="article" />
  <meta property="og:title" content={data.title} />
  <meta property="og:description" content={data.description} />
  <meta property="og:url" content={data.canonicalUrl} />
  <meta property="og:site_name" content="Orvo" />
  <meta property="article:published_time" content={data.date} />
  <meta name="twitter:card" content={data.cover ? 'summary_large_image' : 'summary'} />
  <meta name="twitter:title" content={data.title} />
  <meta name="twitter:description" content={data.description} />
  {#if data.cover}
    <meta property="og:image" content={new URL(data.cover.src, data.canonicalUrl).href} />
    <meta property="og:image:alt" content={data.cover.alt} />
    <meta property="og:image:width" content={String(data.cover.width)} />
    <meta property="og:image:height" content={String(data.cover.height)} />
    <meta name="twitter:image" content={new URL(data.cover.src, data.canonicalUrl).href} />
    <meta name="twitter:image:alt" content={data.cover.alt} />
  {/if}
  {#if data.draft}
    <meta name="robots" content="noindex" />
  {:else}
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- Escaped structured data from repository-owned Markdown. -->
    {@html `<script type="application/ld+json">${articleJsonLd}</script>`}
  {/if}
</svelte:head>

<main class="mx-auto w-full max-w-6xl px-3 pt-28 sm:px-6 md:pt-32">
  <div
    class="mx-auto max-w-[65ch] lg:grid lg:max-w-none lg:grid-cols-[minmax(0,65ch)_14rem] lg:justify-center lg:gap-12 xl:gap-16"
  >
    <div>
      <a
        href={resolve('/blog')}
        class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm transition-colors"
      >
        <IconChevronLeft class="size-4" />
        Blog
      </a>

      <header class="mt-8 border-b pb-8">
        <div class="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <a
            href={`${resolve('/blog')}?category=${data.category.toLowerCase()}`}
            class="hover:text-foreground transition-colors">{data.category}</a
          >
          <span aria-hidden="true">·</span>
          <time datetime={data.date}>
            {new Date(`${data.date}T00:00:00Z`).toLocaleDateString('en-US', {
              month: 'long',
              day: 'numeric',
              year: 'numeric',
              timeZone: 'UTC'
            })}
          </time>
          <span aria-hidden="true">·</span>
          <span>{data.readingMinutes} min read</span>
        </div>
        {#if data.draft}
          <p class="text-muted-foreground mt-2 text-sm">Draft preview</p>
        {/if}
        <h1 class="mt-4 text-4xl font-medium tracking-tighter text-balance sm:text-5xl">
          {data.title}
        </h1>
        <p class="text-muted-foreground mt-4 text-lg text-pretty">{data.description}</p>
        <div class="mt-6 flex items-center gap-2.5 text-sm font-medium">
          {#if data.author === 'Decie' || data.author === 'Decie Femayi'}
            <img
              src={DecieAvatar}
              alt=""
              width="32"
              height="32"
              class="size-8 shrink-0 rounded-full object-cover"
            />
          {/if}
          <span>{data.author}</span>
        </div>
        {#if data.cover}
          <img
            src={data.cover.src}
            alt={data.cover.alt}
            width={data.cover.width}
            height={data.cover.height}
            class="border-foreground/20 mt-8 block h-auto w-full rounded-xl border"
          />
        {/if}
      </header>

      {#if data.toc.length}
        <details class="group border-foreground/20 mt-8 rounded-xl border lg:hidden">
          <summary
            class="focus-visible:ring-ring/40 flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-medium outline-none focus-visible:ring-[3px] [&::-webkit-details-marker]:hidden"
          >
            Table of contents
            <IconChevronDown
              class="text-muted-foreground size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </summary>
          <div class="px-4 pb-4">
            <BlogToc headings={data.toc} {activeHeading} showTitle={false} />
          </div>
        </details>
      {/if}

      <article
        bind:this={articleElement}
        class="docs-content prose mt-10 max-w-none [&_h1,&_h2,&_h3,&_h4,&_h5]:font-medium"
      >
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- HTML is rendered server-side from repository-owned Markdown, never user input. -->
        {@html data.html}
      </article>
    </div>

    <aside class="hidden lg:block" aria-label="Article sidebar">
      <div class="sticky top-28">
        {#if data.toc.length}
          <BlogToc headings={data.toc} {activeHeading} />
        {/if}
        <SidebarCta />
      </div>
    </aside>
  </div>

  <div class="mt-16 border-t">
    <CtaSection placement="blog_article_cta" />
  </div>
</main>

<style>
  article :global(:not(pre) > code) {
    overflow-wrap: anywhere;
  }

  article :global(h2[id]),
  article :global(h3[id]) {
    scroll-margin-top: 7rem;
  }
</style>
