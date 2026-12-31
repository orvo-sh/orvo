<script lang="ts">
  import { PRO_PLAN } from '$lib/pricing';
  import { track } from '@repo/analytics';
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { Button } from '@repo/components/ui/button';
  import { PixelBackground } from '@repo/components/ui/pixel-background';
  import { IconArrowRight } from '@tabler/icons-svelte';
</script>

<section
  class="border-foreground/20 bg-secondary relative mt-8 w-full max-w-60 rounded-xl border p-4 pt-8"
  aria-labelledby="blog-sidebar-cta-heading"
  data-testid="blog-sidebar-cta"
>
  <div
    aria-hidden="true"
    class="pointer-events-none absolute top-0 right-0 size-20 overflow-hidden rounded-tr-xl [mask-image:radial-gradient(circle_at_top_right,black_15%,transparent_75%)]"
  >
    <PixelBackground
      class="text-highlight"
      colorScale={[0.5, 0.72, 1]}
      density={0.65}
      maxOpacity={0.35}
      valleyOffset={-1}
      vShapeIntensity={0}
      fadeStart={-1}
      fadeEnd={0}
      accentRatio={0.25}
      gridSpacing={7}
      minSquareSize={2}
      maxSquareSize={4}
    />
  </div>

  <OrvoLogo alt="" class="pointer-events-none absolute -top-5 right-4 size-12" />

  <h2 id="blog-sidebar-cta-heading" class="relative text-base font-medium tracking-tight">
    Try Orvo on your own app
  </h2>

  <p class="text-secondary-foreground relative mt-1.5 text-sm leading-relaxed">
    Logs, traces, and metrics in one place. {PRO_PLAN.trialDays} days free, no card required.
  </p>

  <Button
    href="https://app.orvo.sh/sign-up"
    size="sm"
    class="relative mt-4 w-full"
    onclick={() => track('signup_clicked', { placement: 'blog_sidebar' })}
  >
    Start free trial
    <IconArrowRight data-slot="button-icon" />
  </Button>
</section>
