<script lang="ts">
  import type { Pt } from '$lib/crayon/geometry';
  import { PRO_PLAN } from '$lib/pricing';
  import { Kbd } from '@repo/components/ui/kbd';
  import OpentelemetrySection from '../../(home)/_components/opentelemetry-section.svelte';
  import ScoutFindPreview from '../../(home)/_components/scout-section/scout-find-preview.svelte';
  import FeatureCard from '../_components/feature-card.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import ScoutExchange from '../_components/scout-exchange.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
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
  description="Search and filter structured logs from every service, follow an error to its trace, and ask Scout AI what happened. No per-host or per-seat fees."
/>

<main>
  <ProductHero
    title="Find the log that explains the failure."
    intro="Log management built on OpenTelemetry. Search structured logs from all your services and follow an error to the request that caused it."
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
      <SectionIntro id="filter-heading" title="Search by anything in the log.">
        Filter by severity, service, message, or any attribute your application sends. Try adding a
        filter, or select a log to see the full record.
      </SectionIntro>
      <div class="mt-9"><LogExplorer /></div>
    </div>
  </section>

  <LogToTrace />

  <section aria-labelledby="ask-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="ask-heading" title="You don’t have to write the query yourself.">
        Ask Scout AI about a log you’re looking at, or describe the logs you need and let Scout
        build the filters.
      </SectionIntro>
      <div class="mt-9 grid gap-6 md:grid-cols-2 lg:grid-cols-12">
        <FeatureCard
          class="lg:col-span-7"
          title="Ask about the log in front of you"
          link={{ href: '/product/scout-ai', label: 'Explore Scout AI' }}
        >
          {#snippet visual()}
            <ScoutExchange
              question="Why is this happening?"
              about="PostgreSQL connection acquisition timed out after 1800 ms"
            >
              All <strong class="font-medium">20 database connections</strong> in payments are in
              use. It started at 14:24, when
              <strong class="font-medium">payments v2.14.3</strong> was deployed. Checkouts now wait 1.8
              seconds for a connection, then fail.
            </ScoutExchange>
          {/snippet}
          Open Scout from any log. It already knows which one you mean, and can look through the related
          traces, metrics, and deployments.
        </FeatureCard>
        <FeatureCard class="lg:col-span-5" title="Describe the logs you need">
          {#snippet visual()}<ScoutFindPreview />{/snippet}
          Press <Kbd>F</Kbd> anywhere in Orvo and say what you’re looking for. Scout opens your logs with
          the filters and time range already set.
        </FeatureCard>
      </div>
    </div>
  </section>

  <OpentelemetrySection />

  <ProductClose
    slug="log-management"
    heading="Questions about logs"
    placement="logs_cta"
    next={['distributed-tracing', 'alerting', 'scout-ai']}
    questions={[
      {
        question: 'How do I send my logs to Orvo?',
        answer:
          'Use an OpenTelemetry SDK or Collector to export them over OTLP HTTP. Most logging libraries have an OpenTelemetry bridge, so you can keep your current logging calls.'
      },
      {
        question: 'Can I collect logs from stdout or files?',
        answer:
          'Yes, with an OpenTelemetry Collector. Its filelog receiver can read container output and log files, then forward them to Orvo. Writing to stdout on its own doesn’t send anything.'
      },
      {
        question: 'Do my logs need to be structured?',
        answer:
          'No. You can search plain text messages as they are. If a message contains JSON, Orvo reads the fields and shows them on the log. Attributes you send can be used as filters.'
      },
      {
        question: 'Can I watch logs in real time?',
        answer: 'Yes. Live mode checks for new logs every four seconds and keeps your filters on.'
      },
      {
        question: 'How long do you keep logs?',
        answer: `Orvo Pro keeps logs, traces, and metrics for ${PRO_PLAN.retentionDays} days. Longer retention is available on an enterprise plan.`
      },
      {
        question: 'Can I share a search with my team?',
        answer:
          'Yes. The time range, filters, and selected log are part of the page’s URL, so anyone in your organisation with access can open the same view.'
      }
    ]}
  />
</main>
