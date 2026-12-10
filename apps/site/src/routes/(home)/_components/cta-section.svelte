<script lang="ts">
  import { PRO_PLAN } from '$lib/pricing';
  import { Button } from '@repo/components/ui/button';
  import { Card, CardContent } from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';
</script>

<section class="px-3 pt-14 pb-20 sm:px-6 md:pt-20 md:pb-28">
  <Card class="mx-auto w-full max-w-6xl gap-0 overflow-hidden p-0 shadow-none">
    <CardContent
      class="flex min-h-72 flex-col items-center justify-center p-6 text-center sm:p-8 md:p-10"
      data-testid="bottom-cta"
    >
      <h2
        class="max-w-xl text-3xl leading-tight font-medium tracking-tight text-balance lg:text-4xl"
      >
        Understand production.<br />Fix what matters.
      </h2>
      <p class="text-secondary-foreground mt-4 max-w-xl leading-relaxed text-balance">
        Try Orvo with your own application, free for {PRO_PLAN.trialDays} days.
      </p>
      <div
        class="mt-7 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row"
      >
        <Button
          href="https://app.orvo.sh/sign-up"
          data-analytics-signup="bottom_cta"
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
    </CardContent>
  </Card>
</section>
