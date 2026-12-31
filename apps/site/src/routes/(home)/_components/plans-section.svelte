<script lang="ts">
  import { PRO_PLAN } from '$lib/pricing';
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import Doodle from '$lib/crayon/doodle.svelte';
  import { IconArrowRight } from '@tabler/icons-svelte';

  const allowances = [
    {
      value: `${PRO_PLAN.includedIngestGb} GB`,
      label: 'Monthly telemetry ingest',
      doodle: 'bars',
      color: '4'
    },
    {
      value: PRO_PLAN.includedScoutCredits.toLocaleString('en-US'),
      label: 'Monthly Scout credits',
      doodle: 'sparkle',
      color: 'yellow'
    },
    {
      value: `${PRO_PLAN.retentionDays} days`,
      label: 'Retention',
      doodle: 'calendar',
      color: '2'
    },
    {
      value: 'Unlimited',
      label: 'Hosts, seats, and queries',
      doodle: 'infinity',
      color: '4'
    }
  ];
</script>

<section class="py-14 md:py-20" aria-labelledby="plans-heading">
  <div class="mx-auto max-w-6xl px-3 md:px-6">
    <div class="space-y-2">
      <h2
        id="plans-heading"
        class="max-w-2xl text-3xl font-medium tracking-tight text-balance lg:text-4xl"
      >
        Grow your infrastructure without per-host fees.
      </h2>
      <p class="text-secondary-foreground text-lg leading-relaxed">
        One plan includes every feature. Try Orvo free for {PRO_PLAN.trialDays} days.
      </p>
    </div>

    <div class="mt-5 grid items-start gap-6 md:mt-6 md:grid-cols-[0.85fr_1.15fr] lg:gap-12">
      <div>
        <div class="relative isolate py-2">
          <p class="relative flex items-baseline gap-3">
            <span
              class="text-[clamp(3rem,6vw,4rem)] leading-none font-medium tracking-[-0.045em] tabular-nums"
            >
              ${PRO_PLAN.priceUsd}
            </span>
            <span class="text-muted-foreground text-sm">/ month</span>
          </p>
        </div>

        <div class="mt-4 flex flex-wrap items-center gap-2">
          <Button
            variant="ink"
            href="https://app.orvo.sh/sign-up"
            onclick={() => track('signup_clicked', { placement: 'home_pricing' })}
            size="lg"
            class="h-11 px-4"
          >
            Start free trial<IconArrowRight data-slot="button-icon" />
          </Button>
          <Button href="/pricing" size="lg" variant="outline" class="h-11 px-4">
            See full pricing
          </Button>
        </div>
      </div>

      <div>
        <dl class="grid grid-cols-2">
          {#each allowances as allowance (allowance.label)}
            <div
              class="border-border grid content-start gap-x-2 gap-y-1 border-b py-3 odd:pr-3 even:pl-3 sm:grid-cols-[1fr_auto] sm:gap-x-3 lg:odd:pr-5 lg:even:pl-5"
            >
              <dt class="text-muted-foreground col-start-1 row-start-3 text-sm sm:row-start-2">
                {allowance.label}
              </dt>
              <dd
                class="col-start-1 row-start-2 text-xl leading-none font-medium tracking-tight tabular-nums sm:row-start-1"
              >
                {allowance.value}
              </dd>
              <dd
                class="row-start-1 mb-1 sm:col-start-2 sm:row-end-3 sm:mb-0 sm:self-center"
                aria-hidden="true"
              >
                <Doodle
                  name={allowance.doodle}
                  color={allowance.color}
                  fill={allowance.doodle === 'sparkle'}
                  class="size-10"
                />
              </dd>
            </div>
          {/each}
        </dl>

        <p class="text-secondary-foreground mt-3">
          Need more ingest or Scout credits? Pay for the additional usage.
        </p>
        <p class="text-muted-foreground mt-1 text-base">
          <span class="whitespace-nowrap"
            >${PRO_PLAN.ingestOveragePerGb.toFixed(2)} per additional GB</span
          >
          of ingest and
          <span class="whitespace-nowrap">${PRO_PLAN.scoutOveragePerThousandCredits} per 1,000</span
          >
          additional Scout credits.
        </p>
      </div>
    </div>
  </div>
</section>
