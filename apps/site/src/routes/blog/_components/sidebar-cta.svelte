<script lang="ts">
  import OrvoLogoTrimmed from '$lib/brand/orvo-logo-trimmed.webp';
  import { PRO_PLAN } from '$lib/pricing';
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import { IconArrowRight } from '@tabler/icons-svelte';
</script>

<section
  class="bg-crayon-wash relative mt-8 w-full max-w-60 rounded-xl p-4 pt-8"
  aria-labelledby="blog-sidebar-cta-heading"
  data-testid="blog-sidebar-cta"
>
  <img
    src={OrvoLogoTrimmed}
    alt=""
    width="304"
    height="212"
    class="pointer-events-none absolute -top-5 right-4 h-auto w-12"
  />

  <h2 id="blog-sidebar-cta-heading" class="relative text-base font-medium tracking-tight">
    Try Orvo on your own app
  </h2>

  <p class="text-secondary-foreground relative mt-1.5 text-sm leading-relaxed">
    Logs, traces, and metrics in one place. {PRO_PLAN.trialDays} days free, no card required.
  </p>

  <Button
    variant="ink"
    href="https://app.orvo.sh/sign-up"
    size="sm"
    class="relative mt-4 w-full"
    onclick={() => track('signup_clicked', { placement: 'blog_sidebar' })}
  >
    Start free trial
    <IconArrowRight data-slot="button-icon" />
  </Button>
</section>
