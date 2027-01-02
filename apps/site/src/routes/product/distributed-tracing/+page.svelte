<script lang="ts">
  import TraceSpan from '$lib/assets/product/traces-span.webp';
  import TracesSlow from '$lib/assets/product/traces-slow.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import OpentelemetrySection from '../../(home)/_components/opentelemetry-section.svelte';
  import FilterChip from '../_components/app-ui/filter-chip.svelte';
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
    [760, 470],
    [830, 410],
    [930, 396],
    [1010, 370],
    [1060, 300],
    [1120, 252],
    [1220, 240],
    [1300, 212],
    [1370, 166],
    [1480, 150],
    [1800, 170],
    [2700, 140]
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
    {
      attribute: 'trace.duration',
      operator: '≥',
      value: '1s',
      text: 'Requests that took a second or longer'
    },
    {
      attribute: 'trace.status',
      operator: '=',
      value: '"error"',
      text: 'Requests with a failed span'
    },
    {
      attribute: 'dependency.name',
      operator: '=',
      value: '"api.stripe.com"',
      text: 'Requests that called Stripe'
    },
    {
      attribute: 'span.customer.plan',
      operator: '=',
      value: '"enterprise"',
      text: 'Any attribute on a span'
    }
  ];
  const ways = [
    {
      from: 'A log',
      text: 'Open the trace linked to any log record that carries a trace ID.',
      href: '/product/log-management'
    },
    {
      from: 'The service map',
      text: 'Select a service or dependency and view its traces for the same time range.',
      href: '/product/service-map'
    },
    {
      from: 'A deployment',
      text: 'Go straight to the failed requests that came after a release.',
      href: '/product/deployment-tracking'
    },
    {
      from: 'An incident',
      text: 'See the traces from around the time the incident opened.',
      href: '/product/alerting'
    }
  ];
</script>

<ProductHead
  slug="distributed-tracing"
  title="Distributed tracing built on OpenTelemetry"
  description="Follow requests across your services, databases, and external APIs. See how long each step took, which call failed, and the attributes behind it."
/>

<main>
  <ProductHero
    title="Follow every request across your services."
    intro="Distributed tracing built on OpenTelemetry. See what a request called, how long each step took, and where it failed."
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
      <SectionIntro id="compare-heading" title="See exactly which step slowed a request down.">
        Here’s the same checkout before and after a payments release. Select a span to see its
        status, timing, and attributes.
      </SectionIntro>
      <div class="mt-9"><TraceCompare /></div>
    </div>
  </section>

  <section aria-labelledby="slow-heading" class="relative overflow-hidden py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <div class="relative z-10 grid items-end gap-x-16 gap-y-8 lg:grid-cols-2">
        <div>
          <SectionIntro id="slow-heading" title="Start with the slowest requests.">
            Sort traces by duration, then narrow them down by service, status, dependency, or any
            attribute on your spans.
          </SectionIntro>
        </div>
        <dl class="divide-y border-y">
          {#each filters as { text, ...filter } (filter.attribute)}
            <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 py-3">
              <dt class="max-w-full min-w-0"><FilterChip {...filter} /></dt>
              <dd class="text-muted-foreground text-base">{text}</dd>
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
      <SectionIntro id="ways-heading" title="Get to the right trace from anywhere.">
        Traces are linked to the rest of your telemetry, so you can start from whatever you noticed
        first.
      </SectionIntro>
      <ul class="mt-8 border-t">
        {#each ways as way (way.from)}
          <li class="border-b">
            <!-- eslint-disable svelte/no-navigation-without-resolve -->
            <a
              href={way.href}
              class="group focus-visible:ring-ring/40 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-1 rounded-md py-4.5 outline-none focus-visible:ring-3 md:grid-cols-[15rem_minmax(0,1fr)_auto]"
            >
              <span class="text-xl font-medium tracking-tight">{way.from}</span>
              <span class="text-muted-foreground text-base leading-relaxed max-md:row-start-2"
                >{way.text}</span
              >
              <span
                class="bg-secondary flex size-8 items-center justify-center rounded-full max-md:row-span-2"
              >
                <IconArrowRight
                  class="text-muted-foreground group-hover:text-foreground size-4"
                  aria-hidden="true"
                />
              </span>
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
        question: 'What’s the difference between a trace and a log?',
        answer:
          'A log records one thing that happened. A trace shows the whole path of a request, including every service it reached and how long each step took. They work best together, so Orvo links a log to its trace when the log carries a trace ID.'
      },
      {
        question: 'Do I need to change my code to start tracing?',
        answer:
          'Usually not much. OpenTelemetry can instrument many web frameworks, database clients, and HTTP libraries automatically. If your application already exports traces, point the exporter or your Collector at Orvo.'
      },
      {
        question: 'Which languages can I trace?',
        answer:
          'Any language with an OpenTelemetry SDK. We have setup guides for Node.js, Python, Go, Java, .NET, and Rust.'
      },
      {
        question: 'Do I have to send every trace?',
        answer:
          'No. You can sample in your SDK or Collector and choose which requests to keep. Many teams keep every error and slow request, and a share of the rest.'
      },
      {
        question: 'Why does my trace stop at one service?',
        answer:
          'The trace context probably isn’t reaching the next one. Each request between services, including messages sent through a queue, needs to carry the W3C traceparent header.'
      },
      {
        question: 'Can I keep using my current tracing tool?',
        answer:
          'Yes. Your Collector can send the same traces to Orvo and your existing backend, so you can compare them before you decide.'
      }
    ]}
  />
</main>
