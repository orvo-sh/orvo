<script lang="ts">
  import Hand from '$lib/crayon/hand.svelte';
  import type { Pt } from '$lib/crayon/geometry';
  import Ribbon from '$lib/crayon/ribbon.svelte';
  import { DEMO_URL } from '$lib/demo';
  import { PRO_PLAN } from '$lib/pricing';
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import { IconArrowRight } from '@tabler/icons-svelte';

  let {
    placement = 'bottom_cta',
    secondary = { label: 'Explore the demo', href: DEMO_URL }
  }: { placement?: string; secondary?: { label: string; href: string } } = $props();

  const wide: Pt[] = [
    [-1300, 560],
    [-700, 640],
    [-240, 560],
    [60, 622],
    [360, 672],
    [640, 628],
    [880, 540],
    [1090, 520],
    [1290, 572],
    [1520, 640],
    [1900, 560],
    [2700, 610]
  ];
  const narrow: Pt[] = [
    [-900, 330],
    [-300, 290],
    [0, 312],
    [200, 318],
    [410, 284],
    [620, 300],
    [820, 322],
    [1200, 290],
    [1900, 320]
  ];

  /** The hand waits behind the ribbon until the visitor gets here. */
  let waiting = $state(false);
  function popUp(node: HTMLElement) {
    waiting = true;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        waiting = false;
        seen.disconnect();
      },
      { threshold: 0.55 }
    );
    seen.observe(node);
    return { destroy: () => seen.disconnect() };
  }
</script>

<section class="relative z-10 -mb-px overflow-hidden lg:h-[780px]" data-testid="bottom-cta">
  <div class="relative z-10 mx-auto w-full max-w-6xl px-3 pt-14 md:px-6 md:pt-24 lg:pt-36">
    <div class="max-w-xl">
      <h2 class="text-4xl font-medium tracking-tight text-balance sm:text-5xl lg:text-6xl">
        Ready to take control of production?
      </h2>
      <p class="text-secondary-foreground mt-4 text-lg leading-relaxed text-balance">
        Start monitoring your applications and infrastructure in minutes. Try with your own
        application, free for {PRO_PLAN.trialDays} days.
      </p>
      <div class="mt-7 flex flex-col gap-3 sm:flex-row">
        <Button
          variant="ink"
          href="https://app.orvo.sh/sign-up"
          onclick={() => track('signup_clicked', { placement })}
          size="lg"
        >
          Start free trial
          <IconArrowRight data-slot="button-icon" />
        </Button>
        <Button
          href={secondary.href}
          onclick={secondary.href === DEMO_URL
            ? () => track('demo_clicked', { placement })
            : undefined}
          variant="outline"
          size="lg">{secondary.label}</Button
        >
      </div>
    </div>
  </div>

  <!-- The hero's ribbon comes back to close the page, and the hand comes up from behind it. -->
  <div
    class="relative h-[400px] w-full lg:absolute lg:inset-0 lg:h-full"
    aria-hidden="true"
    use:popUp
  >
    <div
      class="hand absolute left-1/2 w-[420px] max-lg:top-4 max-lg:-ml-[210px] lg:top-[8px] lg:ml-[36px] lg:w-[700px]"
      class:waiting
    >
      <Hand class="relative aspect-[1400/1160] w-full" />
    </div>
    <Ribbon
      solid
      seed={41}
      w={38}
      size={[1440, 780]}
      knots={wide}
      ground={wide}
      class="absolute bottom-0 left-1/2 -translate-x-1/2 max-lg:hidden"
    />
    <Ribbon
      solid
      seed={41}
      w={22}
      size={[820, 400]}
      knots={narrow}
      ground={narrow}
      class="absolute bottom-0 left-1/2 -translate-x-1/2 lg:hidden"
    />
  </div>
</section>

<style>
  @media (prefers-reduced-motion: no-preference) {
    .hand {
      transition: transform 900ms cubic-bezier(0.2, 1.25, 0.35, 1);
    }
    .waiting {
      transform: translateY(80%);
    }
  }
</style>
