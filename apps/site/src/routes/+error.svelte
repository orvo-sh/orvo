<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import Hand from '$lib/crayon/hand.svelte';
  import type { Pt } from '$lib/crayon/geometry';
  import Ribbon from '$lib/crayon/ribbon.svelte';
  import { Button } from '@repo/components/ui/button';

  const missing = $derived(page.status === 404);

  const wide: Pt[] = [
    [-1300, 500],
    [-600, 560],
    [-160, 510],
    [200, 556],
    [560, 590],
    [860, 520],
    [1090, 480],
    [1320, 520],
    [1700, 570],
    [2700, 510]
  ];
  const narrow: Pt[] = [
    [-900, 300],
    [-300, 270],
    [0, 290],
    [200, 296],
    [410, 264],
    [620, 280],
    [820, 300],
    [1700, 280]
  ];
</script>

<svelte:head>
  <title>{missing ? 'Page not found' : 'Something went wrong'} · Orvo</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main class="relative -mb-px overflow-hidden lg:h-[700px]">
  <div class="relative z-10 mx-auto w-full max-w-6xl px-3 pt-28 md:px-6 lg:pt-44">
    <div class="max-w-xl">
      <p class="text-muted-foreground font-mono text-sm">{page.status}</p>
      <h1 class="mt-3 text-4xl font-medium text-balance sm:text-5xl lg:text-6xl">
        {missing ? "There's nothing here." : 'Something went wrong.'}
      </h1>
      <p class="text-secondary-foreground mt-4 text-lg leading-relaxed text-balance">
        {missing
          ? 'The page may have moved, or the link may be wrong.'
          : 'That one is on us. Try again in a moment.'}
      </p>
      <div class="mt-7 flex flex-col gap-3 sm:flex-row">
        <Button variant="ink" href={resolve('/')} size="lg">Go home</Button>
        <Button href={resolve('/docs')} variant="outline" size="lg">Read the docs</Button>
      </div>
    </div>
  </div>
  <div class="relative h-[360px] w-full lg:absolute lg:inset-0 lg:h-full" aria-hidden="true">
    <div
      class="absolute left-1/2 w-[380px] max-lg:top-2 max-lg:-ml-[190px] lg:top-[56px] lg:ml-[70px] lg:w-[600px]"
    >
      <Hand class="relative aspect-[1400/1160] w-full" />
    </div>
    <Ribbon
      solid
      seed={23}
      w={34}
      size={[1440, 700]}
      knots={wide}
      ground={wide}
      class="absolute bottom-0 left-1/2 -translate-x-1/2 max-lg:hidden"
    />
    <Ribbon
      solid
      seed={23}
      w={22}
      size={[820, 360]}
      knots={narrow}
      ground={narrow}
      class="absolute bottom-0 left-1/2 -translate-x-1/2 lg:hidden"
    />
  </div>
</main>
