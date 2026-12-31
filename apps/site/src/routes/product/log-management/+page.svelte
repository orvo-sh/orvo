<script lang="ts">
  import type { Pt } from '$lib/crayon/geometry';
  import { PRO_PLAN } from '$lib/pricing';
  import { IconCircleFilled, IconSparkles2 } from '@tabler/icons-svelte';
  import OpentelemetrySection from '../../(home)/_components/opentelemetry-section.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import ScoutExchange from '../_components/scout-exchange.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TextLink from '../_components/text-link.svelte';
  import WashBand from '../_components/wash-band.svelte';
  import LogExplorer from './_components/log-explorer.svelte';
  import LogToTrace from './_components/log-to-trace.svelte';

  const wide: Pt[] = [
    [2700, 210],
    [2100, 120],
    [1700, 190],
    [1460, 170],
    [1270, 200],
    [1130, 300],
    [1010, 420],
    [820, 520],
    [520, 560],
    [220, 530],
    [0, 570],
    [-300, 540],
    [-1300, 600]
  ];
  const narrow: Pt[] = [
    [1500, 440],
    [700, 490],
    [430, 500],
    [300, 530],
    [170, 570],
    [0, 570],
    [-300, 590],
    [-800, 560]
  ];
</script>

<ProductHead
  slug="log-management"
  title="Log management built on OpenTelemetry"
  description="Search and filter structured logs, follow any error to its trace, and ask Scout AI what went wrong. No per-host or per-seat fees."
/>

<main>
  <ProductHero
    title="Find the log that explains the failure."
    intro="Log management built on OpenTelemetry. Search structured logs from every service, then follow an error to the request that caused it."
    placement="logs"
    docs="/docs/product/logs"
    seed={7}
    wide={{ knots: wide }}
    narrow={{ knots: narrow }}
    image={{
      src: '/docs/screenshots/product/logs-record.webp',
      alt: 'Orvo logs with a PostgreSQL timeout from the payments service open, showing its attributes and a link to the checkout trace',
      width: 2810,
      height: 1600,
      phone: [235, -40]
    }}
  />

  <section aria-labelledby="filter-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <h2
        id="filter-heading"
        class="max-w-2xl text-3xl font-medium tracking-tight text-balance lg:text-4xl"
      >
        Filter by anything in the log.
      </h2>
      <p class="text-secondary-foreground mt-3 mb-8 max-w-150 text-lg leading-relaxed">
        Severity, service, message text, or any attribute your code attaches. Add a few filters and
        watch a failed checkout come down to one line.
      </p>
      <LogExplorer />
    </div>
  </section>

  <LogToTrace />

  <WashBand labelledby="logs-scout-heading">
    <div class="grid grid-cols-1 items-center gap-x-16 gap-y-10 lg:grid-cols-[0.8fr_1.2fr]">
      <div>
        <SectionIntro id="logs-scout-heading" title="Or skip the query and ask.">
          Open Scout AI from any log and it already knows which one you mean. It reads the traces,
          metrics, and releases around it too.
        </SectionIntro>
        <p
          class="border-foreground/25 bg-background mt-6 flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-base"
        >
          <IconSparkles2 class="text-primary size-4.5 shrink-0" aria-hidden="true" />
          Payment timeouts in the last hour
        </p>
        <p class="text-secondary-foreground mt-3 text-lg leading-relaxed">
          Can’t remember what you’re looking for? Press F, describe it, and your logs open with the
          filters set.
        </p>
        <TextLink href="/product/scout-ai" class="bg-background/70 hover:bg-background mt-5"
          >Meet Scout AI</TextLink
        >
      </div>
      <div class="border-foreground/20 bg-background rounded-xl border p-4 sm:p-6">
        <ScoutExchange
          question="Why is this happening?"
          about="PostgreSQL connection acquisition timed out after 1800 ms"
        >
          <p class="text-lg font-medium text-pretty">
            All 20 of the payments service’s database connections are in use.
          </p>
          <p class="mt-2 text-pretty">
            It started at 14:24, when payments v2.14.3 was deployed. Checkouts now wait 1.8 seconds
            for a connection and then fail.
          </p>
          <ul class="border-foreground/15 mt-4 divide-y rounded-lg border font-mono text-[0.8rem]">
            {#each [{ time: '14:29:44', text: 'PostgreSQL pool saturated: 20 active connections, 0 idle', color: 'text-amber-500' }, { time: '14:29:49', text: 'POST /v1/checkout failed: payment confirmation timed out', color: 'text-destructive' }] as log (log.time)}
              <li class="flex items-baseline gap-3 px-3.5 py-2.5 leading-5">
                <IconCircleFilled class="size-2 shrink-0 {log.color}" aria-hidden="true" />
                <span class="text-muted-foreground tabular-nums">{log.time}</span>
                <span class="min-w-0 break-words">{log.text}</span>
              </li>
            {/each}
          </ul>
          <p class="mt-4 text-pretty">
            Roll payments back first, then look for what’s holding connections open.
          </p>
        </ScoutExchange>
      </div>
    </div>
  </WashBand>

  <OpentelemetrySection />

  <ProductClose
    slug="log-management"
    heading="Questions about logs"
    placement="logs_cta"
    next={['distributed-tracing', 'alerting', 'scout-ai']}
    questions={[
      {
        question: 'How do I send logs to Orvo?',
        answer:
          'Send them over OTLP HTTP from an OpenTelemetry SDK or your Collector. Writing to stdout alone isn’t enough: add a log bridge in your app, or have a Collector pick the output up.'
      },
      {
        question: 'Can I watch logs as they arrive?',
        answer: 'Yes. Live mode checks for new logs every four seconds and keeps your filters on.'
      },
      {
        question: 'How long are logs kept?',
        answer: `Pro keeps logs, traces, and metrics for ${PRO_PLAN.retentionDays} days. Enterprise retention can be customised.`
      },
      {
        question: 'Can I share a search with my team?',
        answer:
          'Yes. Your time range, filters, and the open log are saved in the URL, so a teammate with access sees what you see.'
      }
    ]}
  />
</main>
