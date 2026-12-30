<script lang="ts">
  import { PRO_PLAN } from '$lib/pricing';
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import { PixelBackground } from '@repo/components/ui/pixel-background';
  import { IconArrowRight } from '@tabler/icons-svelte';

  const allowances = [
    {
      value: `${PRO_PLAN.includedIngestGb} GB`,
      label: 'Monthly telemetry ingest',
      pixels: ['111001110', '121001211', '112111211', '122112221', '221222122']
    },
    {
      value: PRO_PLAN.includedScoutCredits.toLocaleString('en-US'),
      label: 'Monthly Scout credits',
      pixels: ['010000210', '121000121', '010010010', '000121000', '100012001']
    },
    {
      value: `${PRO_PLAN.retentionDays} days`,
      label: 'Retention',
      pixels: ['020000020', '222222222', '201010102', '210102002', '222222222']
    },
    {
      value: 'Unlimited',
      label: 'Hosts, seats, and queries',
      pixels: ['022000220', '200202002', '200020002', '200202002', '022000220']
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
          <PixelBackground
            shape="focus"
            class="text-primary -left-12 w-[min(24rem,calc(100%+3rem))]"
            colorScale={[0.5, 0.72, 1]}
            density={1.25}
            maxOpacity={0.32}
            accentRatio={0.1}
            gridSpacing={7}
            minSquareSize={2}
            maxSquareSize={4}
            fadeStart={0}
            fadeEnd={0.35}
            animationSpeed={0.8}
          />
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
                class="allowance-pixels text-primary row-start-1 mb-1 sm:col-start-2 sm:row-end-3 sm:mb-0 sm:self-center"
                aria-hidden="true"
              >
                {#each allowance.pixels as row, y (y)}
                  {#each [...row] as pixel, x (x)}
                    {#if pixel !== '0'}
                      <span
                        class:lit={pixel === '2'}
                        style:grid-area={`${y + 1} / ${x + 1}`}
                        style:animation-delay={`-${((x * 17 + y * 13) % 31) / 10}s`}
                      ></span>
                    {/if}
                  {/each}
                {/each}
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

<style>
  .allowance-pixels {
    display: grid;
    width: max-content;
    grid-template-columns: repeat(9, 3px);
    grid-template-rows: repeat(5, 3px);
    gap: 1px;
  }

  .allowance-pixels span {
    background: currentColor;
    opacity: 0.28;
  }

  .allowance-pixels .lit {
    opacity: 0.65;
  }

  @media (prefers-reduced-motion: no-preference) {
    .allowance-pixels span {
      animation: shimmer 3.2s ease-in-out infinite alternate;
    }
  }

  @keyframes shimmer {
    45% {
      opacity: 0.85;
    }
  }
</style>
