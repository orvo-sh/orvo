<script lang="ts">
  import TraceSpan from '$lib/assets/product/traces-span.webp';
  import TracesSlow from '$lib/assets/product/traces-slow.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import OpentelemetrySection from '../../(home)/_components/opentelemetry-section.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TraceCompare from './_components/trace-compare.svelte';

  // Steps down like the spans in a waterfall.
  const wide: Pt[] = [
    [-1300, 640],
    [-300, 610],
    [100, 640],
    [500, 600],
    [690, 560],
    [745, 440],
    [800, 372],
    [900, 356],
    [990, 340],
    [1042, 262],
    [1092, 200],
    [1190, 184],
    [1290, 160],
    [1350, 90],
    [1420, 40],
    [1700, 10],
    [2700, 40]
  ];
  const narrow: Pt[] = [
    [-800, 640],
    [-120, 624],
    [40, 612],
    [130, 574],
    [190, 534],
    [260, 516],
    [330, 474],
    [420, 450],
    [1300, 430]
  ];

  const filters = [
    { code: 'trace.duration ≥ 1s', text: 'Everything that took a second or more' },
    { code: 'trace.status = error', text: 'Requests where any step failed' },
    { code: 'dependency.name = api.stripe.com', text: 'Only the ones that called Stripe' },
    { code: 'span.customer.plan = enterprise', text: 'Any attribute your own code adds' }
  ];
  const ways = [
    {
      from: 'a log',
      text: 'Open an error and its trace is one click away.',
      href: '/product/log-management'
    },
    {
      from: 'the service map',
      text: 'Pick a red service and see its requests for that window.',
      href: '/product/service-map'
    },
    {
      from: 'a release',
      text: 'Jump to the errors that started after it shipped.',
      href: '/product/deployment-tracking'
    },
    {
      from: 'an incident',
      text: 'Get the traces from the minutes around it.',
      href: '/product/alerting'
    }
  ];
</script>

<ProductHead
  slug="distributed-tracing"
  title="Distributed tracing built on OpenTelemetry"
  description="Follow a request through every service, query, and API call. See which step was slow, which one failed, and why. No proprietary SDKs."
/>

<main>
  <ProductHero
    title="See where a slow request spent its time."
    intro="Distributed tracing built on OpenTelemetry. Follow one request through every service, query, and API call it touched."
    placement="tracing"
    docs="/docs/product/traces"
    seed={9}
    wide={{ knots: wide }}
    narrow={{ knots: narrow }}
    image={{
      src: TraceSpan,
      alt: 'A failed checkout trace in Orvo, with the PostgreSQL connection wait selected and its details open',
      width: 3040,
      height: 1800,
      phone: [235, -36]
    }}
  />

  <section aria-labelledby="compare-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="compare-heading" title="The same checkout, before and after a release.">
        Payments v2.14.3 shipped at 14:24. By 14:30, checkouts that took a fifth of a second were
        failing after two. Pick a step to see what it was doing.
      </SectionIntro>
      <div class="mt-9"><TraceCompare /></div>
    </div>
  </section>

  <section aria-labelledby="slow-heading" class="relative overflow-hidden py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <div class="relative z-10 grid items-end gap-x-16 gap-y-8 lg:grid-cols-2">
        <div>
          <SectionIntro id="slow-heading" title="Start with the worst ones.">
            Sort by duration, then filter by service, status, or anything your code attaches to a
            span.
          </SectionIntro>
        </div>
        <dl class="relative z-10 divide-y border-y">
          {#each filters as filter (filter.code)}
            <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2.5">
              <dt class="font-mono text-[0.8rem] font-medium">{filter.code}</dt>
              <dd class="text-muted-foreground text-base">{filter.text}</dd>
            </div>
          {/each}
        </dl>
      </div>
      <div class="relative mt-12">
        <Scribble
          size={[760, 520]}
          color="color-mix(in oklab, var(--color-crayon-2) 72%, white)"
          w={46}
          seed={6}
          class="absolute -top-[14%] -right-[13%] w-[66%] lg:-top-[13%]"
        />
        <div
          class="border-foreground/20 bg-card relative overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
        >
          <img
            src={TracesSlow}
            alt="The Orvo traces list, filtered to payments requests over one second and sorted by duration, with failed checkouts in red"
            width="3040"
            height="1520"
            loading="lazy"
            class="relative h-auto w-full max-w-none max-sm:left-[-36%] max-sm:w-[235%]"
          />
        </div>
      </div>
    </div>
  </section>

  <section aria-labelledby="ways-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="ways-heading" title="Or arrive from wherever you noticed." />
      <ul class="mt-8 border-t">
        {#each ways as way (way.from)}
          <li class="border-b">
            <!-- eslint-disable svelte/no-navigation-without-resolve -->
            <a
              href={way.href}
              class="group focus-visible:ring-ring/40 grid items-center gap-x-8 gap-y-1 rounded-md py-5 outline-none focus-visible:ring-3 md:grid-cols-[19rem_minmax(0,1fr)_auto]"
            >
              <span class="text-2xl font-medium tracking-tight">From {way.from}</span>
              <span class="text-secondary-foreground text-lg leading-relaxed">{way.text}</span>
              <IconArrowRight
                class="text-muted-foreground group-hover:text-foreground size-5 transition-transform motion-safe:group-hover:translate-x-1 max-md:hidden"
                aria-hidden="true"
              />
            </a>
            <!-- eslint-enable svelte/no-navigation-without-resolve -->
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <OpentelemetrySection />

  <ProductClose
    slug="distributed-tracing"
    heading="Questions about tracing"
    placement="tracing_cta"
    next={['service-map', 'log-management', 'scout-ai']}
    questions={[
      {
        question: 'Do I have to change my code?',
        answer:
          'Often very little. OpenTelemetry can instrument common frameworks, databases, and HTTP clients for you. If you already export traces, point the exporter or your Collector at Orvo.'
      },
      {
        question: 'Why is a service missing from my trace?',
        answer:
          'Usually the trace context didn’t reach it. Each call between services needs to pass the W3C traceparent header, including calls that go through a queue.'
      },
      {
        question: 'Do you sample my traces?',
        answer:
          'Sampling is set in your SDK or Collector, so you decide what to keep before you send it.'
      },
      {
        question: 'Do you support gRPC?',
        answer:
          'Orvo receives OTLP over HTTP, as protobuf or JSON. If your services export over gRPC, run them through an OpenTelemetry Collector and it will convert them.'
      }
    ]}
  />
</main>
