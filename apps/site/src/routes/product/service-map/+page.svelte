<script lang="ts">
  import TracesList from '$lib/assets/product/traces-list.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
  import { Card, CardContent } from '@repo/components/ui/card';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TextLink from '../_components/text-link.svelte';
  import LiveMap from './_components/live-map.svelte';
  import type { Icon } from './_components/map-data';
  import MapIcon from './_components/map-icon.svelte';

  // One ribbon that splits into four, like a request fanning out.
  const wide: Pt[][] = [
    [
      [-1300, 580],
      [-200, 560],
      [300, 545],
      [620, 470],
      [800, 350],
      [980, 196],
      [1160, 132],
      [1440, 120],
      [2700, 110]
    ],
    [
      [-1300, 610],
      [-200, 590],
      [300, 575],
      [640, 505],
      [840, 390],
      [1010, 280],
      [1180, 226],
      [1440, 216],
      [2700, 205]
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

  const kinds: {
    title: string;
    text: string;
    from: { name: string; icon: Icon };
    to: { name: string; icon: Icon; detail: string; errors: string; bad?: boolean };
  }[] = [
    {
      title: 'Databases',
      text: 'See which services share a database and how long their queries take.',
      from: { name: 'inventory-service', icon: 'python' },
      to: { name: 'postgres', icon: 'postgresql', detail: 'p95 84 ms', errors: '0.2% errors' }
    },
    {
      title: 'Queues',
      text: 'Follow a message from the service that sent it to the one that picked it up.',
      from: { name: 'payments-service', icon: 'nodejs' },
      to: { name: 'kafka', icon: 'kafka', detail: 'p95 28 ms', errors: '<0.1% errors' }
    },
    {
      title: 'External APIs',
      text: 'Measure how Stripe, Resend, and other providers are performing for you.',
      from: { name: 'payments-service', icon: 'nodejs' },
      to: {
        name: 'api.stripe.com',
        icon: 'stripe',
        detail: 'p95 816 ms',
        errors: '2.7% errors',
        bad: true
      }
    }
  ];
</script>

<ProductHead
  slug="service-map"
  title="Service map: see how your services connect"
  description="A live map of your services, databases, queues, and external APIs, built from your OpenTelemetry traces. Find what’s failing and open its requests."
/>

<main>
  <ProductHero
    title="See how your services connect."
    intro="A live map of your services, databases, queues, and external APIs. Orvo builds it from your traces, so it’s always up to date."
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
        Checkout is slow, but the problem is somewhere else. Select a service to see what calls it
        and what it depends on.
      </SectionIntro>
      <div class="mt-9"><LiveMap /></div>
    </div>
  </section>

  <section aria-labelledby="kinds-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="kinds-heading" title="It includes what you don’t run yourself.">
        Orvo measures each dependency from the services that call it, so you don’t need to install
        anything on the other side.
      </SectionIntro>
      <ul class="mt-9 grid grid-cols-1 gap-6 md:grid-cols-3">
        {#each kinds as kind (kind.title)}
          <li class="min-w-0">
            <Card
              class="border-foreground/20 h-full gap-0 overflow-hidden border p-0 shadow-none ring-0"
            >
              <div class="flex flex-col items-center p-5 pb-3" aria-hidden="true">
                <span
                  class="bg-card ring-foreground/10 flex h-11 w-56 max-w-full items-center gap-2 rounded-lg px-3 text-sm font-medium shadow-xs ring-1"
                >
                  <MapIcon icon={kind.from.icon} />{kind.from.name}
                </span>
                <svg
                  viewBox="0 0 12 30"
                  class="h-7.5 w-3"
                  fill="none"
                  stroke="var(--color-muted-foreground)"
                  stroke-width="1.2"
                >
                  <path d="M6 0 V28 M2 24 L6 28.5 L10 24" />
                </svg>
                <span
                  class={[
                    'bg-card w-56 max-w-full rounded-lg p-3 shadow-xs ring-1',
                    kind.to.bad ? 'ring-destructive/25' : 'ring-foreground/10'
                  ]}
                >
                  <span class="flex items-center gap-2 text-sm font-medium">
                    <MapIcon icon={kind.to.icon} />{kind.to.name}
                    <span class="text-muted-foreground ml-auto text-xs font-normal">External</span>
                  </span>
                  <span
                    class="text-muted-foreground mt-2.5 flex justify-between text-xs tabular-nums"
                  >
                    <span class={kind.to.bad ? 'text-destructive' : ''}>{kind.to.errors}</span>
                    <span>{kind.to.detail}</span>
                  </span>
                </span>
              </div>
              <CardContent class="p-5 pt-3">
                <h3 class="text-secondary-foreground text-lg font-medium">{kind.title}</h3>
                <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">{kind.text}</p>
              </CardContent>
            </Card>
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <section aria-labelledby="open-heading" class="relative overflow-hidden py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-3 md:px-6 lg:grid-cols-[0.75fr_1.25fr] lg:gap-14"
    >
      <div class="relative z-10">
        <SectionIntro id="open-heading" title="Open the requests behind any service.">
          Once you’ve found the service, view its traces for the same time range. The filters are
          already set for you.
        </SectionIntro>
        <TextLink href="/product/distributed-tracing" class="mt-5">Explore traces</TextLink>
      </div>
      <div class="relative">
        <Scribble
          size={[760, 520]}
          color="color-mix(in oklab, var(--color-crayon-2) 72%, white)"
          w={46}
          seed={6}
          class="absolute -right-[16%] -bottom-[26%] w-[88%]"
        />
        <div
          class="border-foreground/20 bg-card relative overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
        >
          <img
            src={TracesList}
            alt="The Orvo traces list filtered to payments-service and sorted by duration, with failed checkouts in red"
            width="1720"
            height="968"
            loading="lazy"
            class="h-auto w-full max-w-none max-sm:w-[170%]"
          />
        </div>
      </div>
    </div>
  </section>

  <ProductClose
    slug="service-map"
    heading="Questions about the service map"
    placement="service_map_cta"
    next={['distributed-tracing', 'metrics-monitoring', 'alerting']}
    questions={[
      {
        question: 'How do I set up the service map?',
        answer:
          'Send traces from your services and the map builds itself. There’s nothing else to install or configure.'
      },
      {
        question: 'Do I need to instrument every service first?',
        answer:
          'No. Start with one. Anything it calls, such as a database, a queue, or another API, already appears on the map. Services you haven’t instrumented show up as external dependencies until you do.'
      },
      {
        question: 'Why aren’t two of my services connected?',
        answer:
          'The trace context probably isn’t being passed between them. Check that the W3C traceparent header travels with the request, or with the message if they communicate through a queue.'
      },
      {
        question: 'Can I see what the map looked like last week?',
        answer:
          'Yes. Choose a preset of up to 7 days, or set your own dates within your retention period.'
      },
      {
        question: 'Is there a limit to how many services it shows?',
        answer:
          'Each view shows up to 50 services, 50 external dependencies, and 100 connections, with the busiest first. A shorter time range helps when you have more than that.'
      }
    ]}
  />
</main>
