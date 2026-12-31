<script lang="ts">
  import { PRO_PLAN } from '$lib/pricing';
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import { IconArrowRight } from '@tabler/icons-svelte';

  let { placement = 'bottom_cta' }: { placement?: string } = $props();
</script>

<section
  class="flex flex-col items-center px-3 pt-14 pb-20 text-center sm:px-6 md:pt-20 md:pb-28"
  data-testid="bottom-cta"
>
  <h2
    class="max-w-xl text-3xl leading-tight font-medium tracking-tight text-balance sm:text-4xl lg:text-5xl"
  >
    Ready to take control of production?
  </h2>
  <p class="text-secondary-foreground mt-4 max-w-xl text-lg leading-relaxed text-balance">
    Start monitoring your applications and infrastructure in minutes. Try with your own application,
    free for {PRO_PLAN.trialDays} days.
  </p>
  <div
    class="mt-7 flex w-full max-w-xs flex-col items-center justify-center gap-3 sm:w-auto sm:max-w-none sm:flex-row"
  >
    <Button
      href="https://app.orvo.sh/sign-up"
      onclick={() => track('signup_clicked', { placement })}
      size="lg"
      class="w-full sm:w-auto"
    >
      Start free trial
      <IconArrowRight data-slot="button-icon" />
    </Button>
    <Button href="/pricing" variant="outline" size="lg" class="w-full sm:w-auto">
      See full pricing
    </Button>
  </div>
</section>
