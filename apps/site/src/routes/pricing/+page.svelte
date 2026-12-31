<script lang="ts">
  import type { Pt } from '$lib/crayon/geometry';
  import Ribbon from '$lib/crayon/ribbon.svelte';
  import { CUSTOM_QUOTE_AT, PRO_PLAN, SCOUT_CREDIT_METER } from '$lib/pricing';
  import SocialImage from '$lib/social-image.svelte';
  import { track } from '@repo/analytics';
  import * as Accordion from '@repo/components/ui/accordion';
  import { Button } from '@repo/components/ui/button';
  import { Slider } from '@repo/components/ui/slider';
  import { IconAsterisk, IconCheck, IconChevronRight } from '@tabler/icons-svelte';
  import CtaSection from '../(home)/_components/cta-section.svelte';

  const wide: Pt[] = [
    [2700, 130],
    [2100, 210],
    [1700, 150],
    [1420, 176],
    [1220, 250],
    [1020, 330],
    [760, 400],
    [420, 440],
    [140, 500],
    [-120, 560],
    [-500, 520],
    [-1300, 580]
  ];
  const narrow: Pt[] = [
    [1500, 250],
    [700, 300],
    [430, 312],
    [300, 330],
    [150, 352],
    [0, 340],
    [-300, 370],
    [-800, 350]
  ];

  const ingestSteps = [
    0,
    25,
    50,
    100,
    150,
    200,
    300,
    500,
    750,
    1000,
    1500,
    2000,
    3000,
    5000,
    CUSTOM_QUOTE_AT.ingestGb
  ];
  const scoutSteps = [
    0,
    250,
    500,
    750,
    PRO_PLAN.includedScoutCredits,
    2_500,
    5_000,
    7_500,
    10_000,
    15_000,
    20_000,
    30_000,
    50_000,
    75_000,
    CUSTOM_QUOTE_AT.scoutCredits
  ];

  let ingestValue = $state(ingestSteps.indexOf(PRO_PLAN.includedIngestGb));
  let scoutValue = $state(scoutSteps.indexOf(PRO_PLAN.includedScoutCredits));

  let ingestGb = $derived(ingestSteps[ingestValue]);
  let scoutCredits = $derived(scoutSteps[scoutValue]);
  let needsCustomQuote = $derived(
    ingestGb >= CUSTOM_QUOTE_AT.ingestGb || scoutCredits >= CUSTOM_QUOTE_AT.scoutCredits
  );
  let ingestOverage = $derived(
    Math.max(0, ingestGb - PRO_PLAN.includedIngestGb) * PRO_PLAN.ingestOveragePerGb
  );
  let scoutOverage = $derived(
    (Math.max(0, scoutCredits - PRO_PLAN.includedScoutCredits) / 1_000) *
      PRO_PLAN.scoutOveragePerThousandCredits
  );
  let estimatedTotal = $derived(PRO_PLAN.priceUsd + ingestOverage + scoutOverage);

  const formatMoney = (value: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2
    }).format(value);

  const formatIngest = (value: number) =>
    value >= 1000
      ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value / 1000)} TB`
      : `${value} GB`;

  const formatScout = (value: number) => value.toLocaleString('en-US');

  const proFeatures = [
    `${PRO_PLAN.includedIngestGb} GB of telemetry and ${formatScout(PRO_PLAN.includedScoutCredits)} Scout credits per month`,
    'Logs, traces, metrics, alerts, and heartbeats',
    'Unlimited dashboards, hosts, seats, and queries',
    'Scout investigations and MCP server',
    `${PRO_PLAN.retentionDays}-day retention and full API access`
  ];

  const enterpriseFeatures = [
    'Custom ingest and retention',
    'Security review and procurement support',
    'Priority support'
  ];
</script>

<svelte:head>
  <title>Pricing — Orvo</title>
  <link rel="canonical" href="https://orvo.sh/pricing" />
  <meta property="og:title" content="Orvo pricing" />
  <meta
    name="description"
    content="Simple Orvo pricing with 150 GB of telemetry ingest, 1,200 Scout credits, and a transparent monthly cost estimator."
  />
</svelte:head>

{#snippet featureList(features: string[])}
  <ul class="space-y-2.5 text-sm">
    {#each features as feature (feature)}
      <li class="flex gap-2.5">
        <IconCheck class="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {feature}
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet meter(
  id: string,
  label: string,
  rate: string,
  steps: number[],
  value: number,
  format: (value: number) => string,
  change: (value: number) => void
)}
  <div class="p-5 sm:p-6">
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <p class="font-medium" id={`${id}-label`}>{label}</p>
      <span class="text-lg font-medium tabular-nums">
        <span class="sr-only">Selected usage: </span>{format(steps[value])}
      </span>
    </div>
    <p class="text-muted-foreground mt-1 text-sm" id={`${id}-rate`}>{rate}</p>
    <Slider
      type="single"
      min={0}
      max={steps.length - 1}
      step={1}
      {value}
      onValueChange={change}
      getThumbAriaProps={(step) => ({
        'aria-labelledby': `${id}-label`,
        'aria-describedby': `${id}-rate`,
        'aria-valuetext': format(steps[step])
      })}
      class="[&_[data-slot=slider-track]]:bg-border mt-2 h-11 [&_[data-slot=slider-thumb]]:size-4 [&_[data-slot=slider-track]]:h-1.5"
    />
    <div aria-hidden="true" class="text-muted-foreground flex justify-between text-xs tabular-nums">
      <span>{format(steps[0])}</span>
      <span>{format(steps[steps.length - 1])}</span>
    </div>
  </div>
{/snippet}

<SocialImage />

<main>
  <section
    class="via-secondary/70 to-background from-secondary border-foreground/20 relative isolate overflow-hidden border-b bg-linear-to-t"
    aria-labelledby="pricing-heading"
  >
    <Ribbon
      size={[1440, 1000]}
      knots={wide}
      ground={wide}
      class="absolute top-0 left-1/2 -z-10 -translate-x-1/2 max-lg:hidden"
    />
    <Ribbon
      w={14}
      size={[390, 1600]}
      knots={narrow}
      ground={narrow}
      class="absolute top-0 left-1/2 -z-10 -translate-x-1/2 lg:hidden"
    />
    <div class="relative mx-auto w-full max-w-6xl px-3 pt-24 pb-10 md:px-6 md:pt-28 md:pb-14">
      <h1 id="pricing-heading" class="mt-5 max-w-4xl text-4xl text-balance sm:text-5xl lg:text-6xl">
        One price for the whole team.
      </h1>
      <p class="text-secondary-foreground mt-3 max-w-2xl text-lg leading-relaxed">
        No per-host, per-seat, or per-query fees. Add telemetry ingest or Scout credits when you
        need more.
      </p>

      <div class="relative mt-6 md:mt-8">
        <div
          class="border-foreground/20 bg-background relative grid overflow-hidden rounded-xl border md:grid-cols-[1.2fr_1fr]"
        >
          <article class="flex flex-col p-5 sm:p-7 md:p-8" aria-labelledby="plan-pro">
            <h2 id="plan-pro" class="text-lg font-medium">Pro</h2>
            <p class="text-muted-foreground mt-1 text-sm">Managed observability for production.</p>
            <p class="mt-5 flex flex-wrap items-baseline gap-x-2">
              <span class="text-5xl tracking-tighter tabular-nums"
                >{formatMoney(PRO_PLAN.priceUsd)}</span
              >
              <span class="text-muted-foreground text-sm">/ month</span>
            </p>
            <div class="mt-5 md:min-h-[4.5rem]">
              <Button
                variant="ink"
                href="https://app.orvo.sh/sign-up"
                onclick={() => track('signup_clicked', { placement: 'pricing_header' })}
                size="lg"
                class="pricing-action w-full sm:w-fit"
              >
                Start {PRO_PLAN.trialDays}-day free trial
                <IconChevronRight data-slot="button-icon" />
              </Button>
              <p class="text-muted-foreground mt-2 flex items-center gap-0.5 text-sm">
                <IconAsterisk class="size-3" aria-hidden="true" />
                <span>No card required</span>
              </p>
            </div>
            <div class="border-foreground/10 mt-5 border-t pt-5">
              {@render featureList(proFeatures)}
            </div>
          </article>

          <article
            class="border-foreground/15 bg-secondary/40 flex flex-col border-t p-5 sm:p-7 md:border-t-0 md:border-l md:p-8"
            aria-labelledby="plan-enterprise"
          >
            <h2 id="plan-enterprise" class="text-lg font-medium">Enterprise</h2>
            <p class="text-muted-foreground mt-1 text-sm">For teams with custom requirements.</p>
            <p class="mt-5 text-5xl tracking-tighter">Custom</p>
            <div class="mt-5 md:min-h-[4.5rem]">
              <Button
                href="mailto:team@orvo.sh"
                variant="outline"
                size="lg"
                class="pricing-action w-full sm:w-fit"
              >
                Contact us
                <IconChevronRight data-slot="button-icon" />
              </Button>
            </div>
            <div class="border-foreground/10 mt-5 border-t pt-5">
              {@render featureList(enterpriseFeatures)}
            </div>
          </article>
        </div>
      </div>
    </div>
  </section>

  <section id="estimate" class="border-foreground/15 scroll-mt-20 border-b py-12 md:py-16">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <h2 class="text-3xl text-balance sm:text-4xl">Estimate your monthly bill.</h2>
      <p class="text-muted-foreground mt-3 max-w-2xl leading-relaxed">
        Choose approximate monthly usage. The estimate assumes overages are enabled for each meter
        that exceeds its allowance.
      </p>

      <div
        class="border-foreground/20 mt-7 grid overflow-hidden rounded-xl border md:mt-9 md:grid-cols-[1.45fr_1fr]"
      >
        <div class="bg-background divide-foreground/10 min-w-0 divide-y">
          {@render meter(
            'telemetry-usage',
            'Telemetry ingest',
            `${PRO_PLAN.includedIngestGb} GB included, then ${formatMoney(PRO_PLAN.ingestOveragePerGb)} per GB`,
            ingestSteps,
            ingestValue,
            formatIngest,
            (value) => (ingestValue = value)
          )}
          {@render meter(
            'scout-usage',
            'Scout credits',
            `${formatScout(PRO_PLAN.includedScoutCredits)} included, then ${formatMoney(PRO_PLAN.scoutOveragePerThousandCredits)} per 1,000 credits`,
            scoutSteps,
            scoutValue,
            formatScout,
            (value) => (scoutValue = value)
          )}
        </div>

        <div
          class="border-foreground/15 bg-secondary/40 border-t p-5 sm:p-6 md:border-t-0 md:border-l"
        >
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 md:block">
            <p id="estimate-label" class="font-medium">Estimated monthly bill</p>
            <output
              for="telemetry-usage scout-usage"
              aria-labelledby="estimate-label"
              class="block text-4xl tracking-tighter tabular-nums md:mt-3"
            >
              {needsCustomQuote ? 'Custom' : formatMoney(estimatedTotal)}
            </output>
          </div>
          {#if needsCustomQuote}
            <p class="text-muted-foreground mt-2 text-sm">Get a quote for this level of usage.</p>
            <Button href="mailto:team@orvo.sh" variant="outline" class="pricing-action mt-4">
              Contact sales
              <IconChevronRight data-slot="button-icon" />
            </Button>
          {:else}
            <p class="text-muted-foreground mt-1 text-sm">Before applicable taxes</p>

            <dl class="border-foreground/10 mt-5 space-y-2.5 border-t pt-4 text-sm">
              <div class="flex justify-between gap-4">
                <dt class="text-muted-foreground">Pro plan</dt>
                <dd class="tabular-nums">{formatMoney(PRO_PLAN.priceUsd)}</dd>
              </div>
              <div class="flex justify-between gap-4">
                <dt class="text-muted-foreground">Ingest overage</dt>
                <dd class="tabular-nums">{formatMoney(ingestOverage)}</dd>
              </div>
              <div class="flex justify-between gap-4">
                <dt class="text-muted-foreground">Scout overage</dt>
                <dd class="tabular-nums">{formatMoney(scoutOverage)}</dd>
              </div>
            </dl>
          {/if}
        </div>
      </div>
    </div>
  </section>

  <section aria-labelledby="pricing-faq-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <h2 id="pricing-faq-heading" class="mb-5 text-3xl font-medium tracking-tight lg:text-4xl">
        Pricing questions
      </h2>

      <Accordion.Root type="single" class="w-full max-w-5xl">
        <Accordion.Item value="ingest">
          <Accordion.Trigger class="gap-3 py-4 text-base md:text-lg"
            >What counts as telemetry ingest?</Accordion.Trigger
          >
          <Accordion.Content
            class="text-muted-foreground max-w-[70ch] pb-4 text-base leading-relaxed"
          >
            The logs, traces, and metrics you send to your Orvo organization share one monthly
            ingest allowance.
          </Accordion.Content>
        </Accordion.Item>
        <Accordion.Item value="scout-credits">
          <Accordion.Trigger class="gap-3 py-4 text-base md:text-lg"
            >How are Scout credits counted?</Accordion.Trigger
          >
          <Accordion.Content
            class="text-muted-foreground max-w-[70ch] pb-4 text-base leading-relaxed"
          >
            For each metered Scout turn, Orvo adds up tokens across its model calls. Input tokens
            count once; output tokens, including billed reasoning, count
            {SCOUT_CREDIT_METER.outputWeight} times. Orvo multiplies that total by
            {SCOUT_CREDIT_METER.multiplier} and rounds up once, with a minimum of one credit. One credit
            covers up to
            {formatScout(Math.floor(1 / SCOUT_CREDIT_METER.multiplier))} input-only tokens or
            {formatScout(
              Math.floor(1 / (SCOUT_CREDIT_METER.multiplier * SCOUT_CREDIT_METER.outputWeight))
            )} output-only tokens. The same calculation applies across models.
          </Accordion.Content>
        </Accordion.Item>
        <Accordion.Item value="overage">
          <Accordion.Trigger class="gap-3 py-4 text-base md:text-lg"
            >What happens after the included usage?</Accordion.Trigger
          >
          <Accordion.Content
            class="text-muted-foreground max-w-[70ch] pb-4 text-base leading-relaxed"
          >
            Ingest and Scout overages are enabled separately. If overage is disabled for a meter,
            usage stops at the included amount. If enabled, extra usage is billed at the rates shown
            above.
          </Accordion.Content>
        </Accordion.Item>
        <Accordion.Item value="retention">
          <Accordion.Trigger class="gap-3 py-4 text-base md:text-lg"
            >How long is telemetry retained?</Accordion.Trigger
          >
          <Accordion.Content
            class="text-muted-foreground max-w-[70ch] pb-4 text-base leading-relaxed"
          >
            Pro retains logs, traces, and metrics for {PRO_PLAN.retentionDays} days. Enterprise retention
            can be customized.
          </Accordion.Content>
        </Accordion.Item>
      </Accordion.Root>
    </div>
  </section>

  <CtaSection placement="pricing_cta" secondary={{ label: 'Read the docs', href: '/docs' }} />
</main>

<style>
  :global(.pricing-action) {
    transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  :global(.pricing-action:active) {
    transform: scale(0.98);
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.pricing-action) {
      transition: none;
    }
  }
</style>
