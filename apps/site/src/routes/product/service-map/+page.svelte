<script lang="ts">
  import type { Pt } from '$lib/crayon/geometry';
  import { GolangIcon } from '@repo/components/icons/golang';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PostgresqlIcon } from '@repo/components/icons/postgresql';
  import { StripeIcon } from '@repo/components/icons/stripe';
  import { IconStack2 } from '@tabler/icons-svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TextLink from '../_components/text-link.svelte';
  import LiveMap from './_components/live-map.svelte';

  // One ribbon that splits into four, like a request fanning out.
  const wide: Pt[][] = [
    [
      [-1300, 580],
      [-200, 560],
      [300, 545],
      [620, 470],
      [800, 330],
      [980, 150],
      [1160, 78],
      [1440, 66],
      [2700, 40]
    ],
    [
      [-1300, 610],
      [-200, 590],
      [300, 575],
      [640, 505],
      [840, 390],
      [1010, 265],
      [1180, 206],
      [1440, 196],
      [2700, 180]
    ],
    [
      [-1300, 640],
      [-200, 620],
      [300, 605],
      [660, 540],
      [860, 446],
      [1030, 366],
      [1200, 332],
      [1440, 326],
      [2700, 320]
    ],
    [
      [-1300, 670],
      [-200, 650],
      [300, 635],
      [680, 575],
      [880, 506],
      [1050, 470],
      [1220, 458],
      [1440, 456],
      [2700, 460]
    ]
  ];
  const narrow: Pt[][] = [
    [
      [-800, 580],
      [-60, 572],
      [60, 560],
      [150, 526],
      [230, 476],
      [310, 452],
      [400, 448],
      [1300, 440]
    ],
    [
      [-800, 597],
      [-60, 589],
      [66, 577],
      [160, 549],
      [240, 512],
      [320, 494],
      [400, 490],
      [1300, 486]
    ],
    [
      [-800, 614],
      [-60, 606],
      [72, 594],
      [170, 572],
      [250, 548],
      [330, 536],
      [400, 533],
      [1300, 530]
    ],
    [
      [-800, 631],
      [-60, 623],
      [78, 611],
      [180, 595],
      [260, 584],
      [340, 578],
      [400, 577],
      [1300, 576]
    ]
  ];

  const kinds = [
    {
      title: 'Databases',
      text: 'Every query your services make, grouped by the server it went to.',
      chain: ['checkout-api', 'postgres'],
      icons: [NodejsIcon, PostgresqlIcon]
    },
    {
      title: 'Queues',
      text: 'The sender, the queue, and whoever picked the message up.',
      chain: ['checkout-api', 'kafka', 'notifications'],
      icons: [NodejsIcon, IconStack2, NodejsIcon]
    },
    {
      title: 'Other people’s APIs',
      text: 'How fast and how reliable they are for you, whatever their status page says.',
      chain: ['payments', 'api.stripe.com'],
      icons: [GolangIcon, StripeIcon]
    }
  ];
</script>

<ProductHead
  slug="service-map"
  title="Service map: see your dependencies live"
  description="A live map of your services, databases, queues, and third-party APIs, drawn from your OpenTelemetry traces. Spot the failing one and open its requests."
/>

<main>
  <ProductHero
    title="See what every service depends on."
    intro="A live map of your services, databases, queues, and third-party APIs. It’s drawn from your traces, so there’s no diagram to keep up to date."
    placement="service_map"
    docs="/docs/product/service-map"
    seed={5}
    wide={{ knots: wide[3]!, strands: wide, ground: wide[3] }}
    narrow={{ knots: narrow[3]!, strands: narrow, ground: narrow[3] }}
    image={{
      src: '/docs/screenshots/product/service-map.webp',
      alt: 'The Orvo service map for an online shop, with payments-service and Stripe outlined in red',
      width: 2880,
      height: 1800,
      phone: [240, -138]
    }}
  />

  <section aria-labelledby="map-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="map-heading" title="Follow the red.">
        Checkout is slow, but checkout isn’t the problem. Pick a service to see who calls it, what
        it’s waiting on, and which of them you can rule out.
      </SectionIntro>
      <div class="mt-9"><LiveMap /></div>
    </div>
  </section>

  <section aria-labelledby="kinds-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="kinds-heading" title="It includes the parts you don’t run.">
        You can’t install an agent on Stripe. You don’t need to. Orvo measures every dependency from
        your side of the call.
      </SectionIntro>
      <ul class="border-foreground/20 mt-10 border-t">
        {#each kinds as kind (kind.title)}
          <li
            class="border-foreground/20 grid items-center gap-x-10 gap-y-4 border-b py-7 lg:grid-cols-[minmax(0,1fr)_34rem]"
          >
            <div>
              <h3 class="text-2xl font-medium tracking-tight">{kind.title}</h3>
              <p class="text-secondary-foreground mt-1.5 max-w-md text-lg leading-relaxed">
                {kind.text}
              </p>
            </div>
            <p class="flex items-center max-sm:text-xs" aria-label={kind.chain.join(' to ')}>
              {#each kind.chain as step, i (step)}
                {@const Icon = kind.icons[i]!}
                {#if i}
                  <span
                    class="wire relative h-px min-w-2 flex-1 min-[375px]:min-w-5"
                    aria-hidden="true"
                  ></span>
                {/if}
                <span
                  class={[
                    'bg-background flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-2.5 text-xs font-medium max-[374px]:gap-1 max-[374px]:px-1.5 max-[374px]:text-[0.65rem] sm:gap-2 sm:px-3.5 sm:text-sm',
                    step.includes('.') || step === 'postgres' || step === 'kafka'
                      ? 'border-foreground/45 border-dashed'
                      : 'border-foreground/25'
                  ]}
                >
                  <Icon class="size-4 object-contain" alt="" aria-hidden="true" />{step}
                </span>
              {/each}
            </p>
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <section aria-labelledby="open-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-10 px-3 md:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14"
    >
      <div>
        <SectionIntro id="open-heading" title="From the map to the exact requests.">
          Found the service? <strong class="font-medium">View traces</strong> opens its requests for the
          same window, already filtered.
        </SectionIntro>
        <TextLink href="/product/distributed-tracing" class="mt-5">See distributed tracing</TextLink
        >
      </div>
      <!-- The right half of the inspector screenshot: the failing service, its neighbours, and the button. -->
      <div
        class="border-foreground/20 bg-card aspect-[4/5] overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)] sm:aspect-[6/5]"
      >
        <img
          src="/docs/screenshots/product/service-map-inspector.webp"
          alt="payments-service open in the Orvo service map, showing 1.82 s p95 latency, a 3.81% error rate, its upstream and downstream services, and a View traces button"
          width="2880"
          height="1800"
          loading="lazy"
          class="size-full object-cover object-right"
        />
      </div>
    </div>
  </section>

  <ProductClose
    slug="service-map"
    heading="Questions about the map"
    placement="service_map_cta"
    next={['distributed-tracing', 'metrics-monitoring', 'alerting']}
    questions={[
      {
        question: 'How do I set it up?',
        answer:
          'Send traces and the map appears. It’s built from the calls in your OpenTelemetry spans, so there’s nothing separate to install or configure.'
      },
      {
        question: 'Why aren’t two of my services connected?',
        answer:
          'Trace context isn’t being passed between them. Check that the W3C traceparent header travels with the call, or with the message if they talk through a queue.'
      },
      {
        question: 'How big can the map get?',
        answer:
          'Each view shows up to 50 services, 50 external dependencies, and 100 connections, busiest first. A shorter time range narrows it to what’s active.'
      },
      {
        question: 'Can I look at last week?',
        answer:
          'Yes. Choose anything from the last 30 minutes to the last 7 days, or set your own dates within your retention period.'
      }
    ]}
  />
</main>

<style>
  .wire {
    background: color-mix(in oklab, var(--color-foreground) 45%, transparent);
  }
  .wire::after {
    content: '';
    position: absolute;
    right: 1px;
    top: -3px;
    width: 7px;
    height: 7px;
    border-top: 1.5px solid var(--color-foreground);
    border-right: 1.5px solid var(--color-foreground);
    transform: rotate(45deg);
    opacity: 0.6;
  }
</style>
