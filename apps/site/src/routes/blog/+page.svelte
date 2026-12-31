<script lang="ts">
  /* eslint-disable svelte/no-navigation-without-resolve -- category links append a query string to resolve('/blog') */
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import DecieAvatar from '$lib/assets/decie-avatar.jpg';
  import PageTop from '$lib/crayon/page-top.svelte';
  import SocialImage from '$lib/social-image.svelte';
  import CtaSection from '../(home)/_components/cta-section.svelte';

  let { data } = $props();
  let mounted = $state(false);

  onMount(() => {
    mounted = true;
  });

  const category = $derived(
    mounted
      ? (data.allCategories.find(
          (name) => name.toLowerCase() === page.url.searchParams.get('category')?.toLowerCase()
        ) ?? null)
      : null
  );
  /** Every view leads with one large post, so filtering never changes the layout. */
  const featured = $derived(
    !category || data.featured?.category === category
      ? data.featured
      : (data.posts.find((post) => post.category === category) ?? null)
  );
  const visiblePosts = $derived(
    data.posts.filter(
      (post) => post.slug !== featured?.slug && (!category || post.category === category)
    )
  );

  const formatDate = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC'
    });
</script>

<svelte:head>
  <title>{category ? `${category} · Blog` : 'Blog'} · Orvo</title>
  <meta
    name="description"
    content="Engineering notes and practical observability guides from the team building Orvo."
  />
  <link rel="canonical" href={data.canonicalUrl} />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="Orvo Blog" />
  <meta
    property="og:description"
    content="Engineering notes and practical observability guides from the team building Orvo."
  />
  <meta property="og:url" content={data.canonicalUrl} />
  <meta property="og:site_name" content="Orvo" />
  <meta name="twitter:title" content="Orvo Blog" />
  <meta
    name="twitter:description"
    content="Engineering notes and practical observability guides from the team building Orvo."
  />
</svelte:head>

<SocialImage />

<main class="min-h-[calc(100svh-22rem)]">
  <PageTop>
    <h1 class="mt-5 max-w-4xl text-4xl text-balance sm:text-5xl lg:text-6xl">Blog</h1>
    <p class="text-secondary-foreground mt-3 max-w-xl text-lg leading-relaxed">
      Engineering notes and practical observability: how we build Orvo, and how to get answers from
      your own telemetry.
    </p>
  </PageTop>

  <div class="mx-auto w-full max-w-6xl px-3 pt-8 pb-16 md:px-6 md:pt-10 md:pb-32">
    {#if data.categories.length}
      <nav
        aria-label="Blog categories"
        class="border-border flex gap-7 overflow-x-auto overflow-y-hidden border-b"
      >
        {#each [null, ...data.categories] as item (item ?? 'all')}
          {@const selected = category === item}
          <a
            href={item ? `${resolve('/blog')}?category=${item.toLowerCase()}` : resolve('/blog')}
            aria-current={selected ? 'page' : undefined}
            data-sveltekit-noscroll
            data-sveltekit-keepfocus
            class={[
              'focus-visible:outline-ring shrink-0 border-b-2 pt-1 pb-3 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2',
              selected
                ? 'border-foreground text-foreground'
                : 'text-muted-foreground hover:border-foreground/20 hover:text-foreground border-transparent'
            ]}
          >
            {item ?? 'All posts'}
          </a>
        {/each}
      </nav>
    {/if}

    {#if featured}
      {@const post = featured}
      <a
        href={resolve('/blog/[slug]', { slug: post.slug })}
        class="group focus-visible:ring-ring/40 mt-10 grid items-start gap-10 rounded-xl outline-none focus-visible:ring-[3px] {post.cover
          ? 'lg:grid-cols-2 lg:gap-16'
          : 'max-w-3xl'}"
      >
        {#if post.cover}
          <div class="border-foreground/20 bg-background overflow-hidden rounded-xl border">
            <img
              src={post.cover.src}
              alt={post.cover.alt}
              width={post.cover.width}
              height={post.cover.height}
              class="block h-auto w-full"
            />
          </div>
        {/if}
        <div>
          <p class="text-muted-foreground text-sm">
            {post.category} · {post.readingMinutes} min read
          </p>
          <h2
            class="group-hover:text-primary mt-3 text-3xl font-medium tracking-tight text-balance transition-colors lg:text-4xl"
          >
            {post.title}
          </h2>
          <p class="text-secondary-foreground mt-4 text-lg leading-relaxed text-pretty">
            {post.description}
          </p>
          <div class="text-muted-foreground mt-5 flex flex-wrap items-center gap-2 text-sm">
            {#if post.author === 'Decie' || post.author === 'Decie Femayi'}
              <img
                src={DecieAvatar}
                alt=""
                width="24"
                height="24"
                class="size-6 shrink-0 rounded-full object-cover"
              />
            {/if}
            <span>{post.author}</span>
            <span aria-hidden="true">·</span>
            <time datetime={post.date}>{formatDate(post.date)}</time>
          </div>
        </div>
      </a>
    {/if}

    {#if visiblePosts.length}
      <div class="divide-border divide-y {featured ? 'mt-14 border-t' : 'mt-8 border-t'}">
        {#each visiblePosts as post (post.slug)}
          <a
            href={resolve('/blog/[slug]', { slug: post.slug })}
            class="group focus-visible:ring-ring/40 grid gap-2 rounded-md py-6 outline-none focus-visible:ring-[3px] md:gap-8 md:py-8 {post.cover
              ? 'md:grid-cols-[14rem_1fr]'
              : 'md:grid-cols-[10rem_1fr]'}"
          >
            {#if post.cover}
              <img
                src={post.cover.src}
                alt=""
                width={post.cover.width}
                height={post.cover.height}
                loading="lazy"
                class="border-foreground/20 mb-2 block h-auto w-full rounded-lg border md:mb-0"
              />
            {:else}
              <time datetime={post.date} class="text-muted-foreground text-sm md:pt-1">
                {formatDate(post.date)}
              </time>
            {/if}
            <div>
              <h2
                class="group-hover:text-primary text-xl font-medium tracking-tight text-balance transition-colors"
              >
                {post.title}
              </h2>
              <p class="text-secondary-foreground mt-2 text-lg leading-relaxed text-pretty">
                {post.description}
              </p>
              <p class="text-muted-foreground mt-3 text-sm">
                {post.category} · {post.readingMinutes} min read{post.cover
                  ? ` · ${formatDate(post.date)}`
                  : ''}
              </p>
            </div>
          </a>
        {/each}
      </div>
    {:else if !featured && category}
      <p class="text-secondary-foreground mt-12 text-lg leading-relaxed">
        No posts in {category} yet.
        <a href={resolve('/blog')} class="text-primary underline-offset-4 hover:underline"
          >See all posts</a
        >
      </p>
    {:else if !featured}
      <div class="max-w-xl py-8 md:py-12">
        <h2 class="text-xl font-medium tracking-tight">Articles are on the way.</h2>
        <p class="text-secondary-foreground mt-3 text-base leading-relaxed">
          For setup and product guides, explore the
          <a href={resolve('/docs')} class="text-primary underline-offset-4 hover:underline"
            >documentation</a
          >.
        </p>
      </div>
    {/if}
  </div>

  <CtaSection placement="blog_index_cta" />
</main>
