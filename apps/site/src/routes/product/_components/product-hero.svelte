<script lang="ts">
  import type { Pt } from '$lib/crayon/geometry';
  import Ribbon from '$lib/crayon/ribbon.svelte';
  import { DEMO_URL } from '$lib/demo';
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import { IconAsterisk, IconChevronRight } from '@tabler/icons-svelte';
  import type { Snippet } from 'svelte';

  type Line = {
    knots: Pt[];
    /** The line everything below is coloured in from. Defaults to the ribbon itself. */
    ground?: Pt[];
    strands?: Pt[][];
    w?: number;
  };
  type Props = {
    title: string;
    intro: string;
    /** Names this page in signup analytics. */
    placement: string;
    docs: string;
    /** Whether the demo shows this product. */
    demo?: boolean;
    seed?: number;
    /** Ribbons for 1440px and 390px frames. */
    wide: Line;
    narrow: Line;
    image?: {
      src: string;
      alt: string;
      width: number;
      height: number;
      /** On phones the full window is too small to read, so frame one part: [zoom %, shift %]. */
      phone?: [number, number];
    };
    children?: Snippet;
  };
  let {
    title,
    intro,
    placement,
    docs,
    demo = true,
    seed = 7,
    wide,
    narrow,
    image,
    children
  }: Props = $props();
</script>

<section
  aria-labelledby="product-heading"
  class="via-secondary/70 to-background from-secondary border-foreground/20 relative isolate overflow-hidden border-b bg-linear-to-t"
>
  <Ribbon
    follow
    {seed}
    size={[1440, 1300]}
    w={wide.w ?? 26}
    knots={wide.knots}
    strands={wide.strands}
    ground={wide.ground ?? wide.knots}
    class="absolute top-0 left-1/2 -z-10 -translate-x-1/2 max-lg:hidden"
  />
  <Ribbon
    follow
    {seed}
    size={[390, 1500]}
    w={narrow.w ?? 15}
    knots={narrow.knots}
    strands={narrow.strands}
    ground={narrow.ground ?? narrow.knots}
    class="absolute top-0 left-1/2 -z-10 -translate-x-1/2 lg:hidden"
  />
  <div class="mx-auto w-full max-w-6xl px-3 pt-24 md:px-6 md:pt-28">
    <h1
      id="product-heading"
      class="mt-5 max-w-2xl text-4xl text-balance sm:text-5xl lg:text-6xl lg:leading-[1.04]"
    >
      {title}
    </h1>
    <p class="text-secondary-foreground mt-3 mb-7 max-w-xl text-lg leading-relaxed text-pretty">
      {intro}
    </p>
    <div class="flex flex-col gap-3 *:w-full sm:flex-row sm:*:w-fit">
      <Button
        variant="ink"
        size="lg"
        href="https://app.orvo.sh/sign-up"
        onclick={() => track('signup_clicked', { placement: `${placement}_hero` })}
      >
        Start free trial <IconChevronRight data-slot="button-icon" />
      </Button>
      {#if demo}
        <Button
          variant="outline"
          size="lg"
          href={DEMO_URL}
          onclick={() => track('demo_clicked', { placement: `${placement}_hero` })}
        >
          Explore the demo
        </Button>
      {/if}
      <Button variant={demo ? 'link' : 'outline'} size="lg" href={docs} class="text-foreground"
        >Read the docs</Button
      >
    </div>
    <p class="text-muted-foreground mt-2 flex items-center gap-0.5 text-sm">
      <IconAsterisk class="size-3" aria-hidden="true" /> no card required
    </p>

    <div class="mt-24 lg:mt-16">
      {#if image}
        <div
          class="border-foreground/20 bg-card overflow-hidden rounded-xl rounded-b-none border border-b-0 shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
        >
          <img
            src={image.src}
            alt={image.alt}
            width={image.width}
            height={image.height}
            fetchpriority="high"
            style:--zoom="{image.phone?.[0] ?? 100}%"
            style:--shift="{image.phone?.[1] ?? 0}%"
            class="relative h-auto w-full max-w-none max-sm:left-(--shift) max-sm:w-(--zoom)"
          />
        </div>
      {:else}
        {@render children?.()}
      {/if}
    </div>
  </div>
</section>
