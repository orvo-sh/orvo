<script lang="ts">
  import Metrics from '$lib/assets/product/metrics.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import DashboardsSection from '../../(home)/_components/dashboards-section.svelte';
  import CodeTabs from '../_components/code-tabs.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TextLink from '../_components/text-link.svelte';
  import MetricExplorer from './_components/metric-explorer.svelte';

  // Flat, then something changes.
  const wide: Pt[] = [
    [-1300, 600],
    [-300, 586],
    [120, 600],
    [420, 570],
    [640, 548],
    [790, 530],
    [890, 470],
    [950, 350],
    [1000, 220],
    [1080, 140],
    [1200, 122],
    [1330, 142],
    [1500, 118],
    [2700, 130]
  ];
  const narrow: Pt[] = [
    [-800, 610],
    [-100, 604],
    [60, 602],
    [160, 588],
    [230, 548],
    [290, 492],
    [360, 462],
    [440, 456],
    [1300, 440]
  ];

  const free = [
    { name: 'Requests', metric: '$request.count', text: 'How busy each service is' },
    { name: 'Errors', metric: '$request.error_count', text: 'How many requests failed' },
    { name: 'Error rate', metric: '$request.error_rate', text: 'What share of them that was' },
    {
      name: 'Latency',
      metric: '$request.duration',
      text: 'Median, p95, p99, average, lowest, and highest'
    }
  ];
  const snippets = [
    {
      label: 'Node.js',
      code: `import { metrics } from '@opentelemetry/api';

const meter = metrics.getMeter('checkout');
const paid = meter.createCounter('orders.paid');

async function checkout(order) {
  await charge(order);
  «paid.add(1, { plan: order.plan });»
}`
    },
    {
      label: 'Python',
      code: `from opentelemetry import metrics

meter = metrics.get_meter("checkout")
paid = meter.create_counter("orders.paid")

def checkout(order):
    charge(order)
    «paid.add(1, {"plan": order.plan})»`
    },
    {
      label: 'Go',
      code: `meter := otel.Meter("checkout")
paid, _ := meter.Int64Counter("orders.paid")

func checkout(ctx context.Context, o Order) error {
	if err := charge(ctx, o); err != nil {
		return err
	}
	«paid.Add(ctx, 1, metric.WithAttributes(
		attribute.String("plan", o.Plan)))»
	return nil
}`
    }
  ];
</script>

<ProductHead
  slug="metrics-monitoring"
  title="Metrics monitoring for OpenTelemetry"
  description="Chart request rates, errors, and latency by service, with every release marked on the line. Request metrics come free with your traces."
/>

<main>
  <ProductHero
    title="Know what changed, and when."
    intro="Metrics monitoring for OpenTelemetry. Chart requests, errors, and latency by service, with every release marked on the line."
    placement="metrics"
    docs="/docs/product/metrics"
    seed={11}
    wide={{ knots: wide }}
    narrow={{ knots: narrow }}
    image={{
      src: Metrics,
      alt: 'Error rate by service in the Orvo metrics explorer, jumping right after a deployment marker',
      width: 2880,
      height: 1440,
      phone: [190, -90]
    }}
  />

  <section aria-labelledby="explore-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="explore-heading" title="Look at it from another side.">
        One release, one hour. Switch the metric and each view tells you something the others don’t.
      </SectionIntro>
      <div class="mt-9"><MetricExplorer /></div>
    </div>
  </section>

  <section aria-labelledby="free-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl gap-x-16 gap-y-10 px-3 md:px-6 lg:grid-cols-[0.85fr_1.15fr]"
    >
      <div>
        <SectionIntro id="free-heading" title="Four metrics you don’t have to set up.">
          If you send traces, Orvo works these out from your incoming requests. Chart them, put them
          on a dashboard, or alert on them straight away.
        </SectionIntro>
        <TextLink href="/product/distributed-tracing" class="mt-5">See distributed tracing</TextLink
        >
      </div>
      <dl class="border-foreground/20 border-t">
        {#each free as item (item.metric)}
          <div
            class="border-foreground/20 grid items-baseline gap-x-6 gap-y-0.5 border-b py-4 sm:grid-cols-[8rem_minmax(0,1fr)]"
          >
            <dt class="text-xl font-medium tracking-tight">{item.name}</dt>
            <dd>
              <span class="text-secondary-foreground block text-lg leading-relaxed"
                >{item.text}</span
              >
              <span class="text-muted-foreground font-mono text-sm">{item.metric}</span>
            </dd>
          </div>
        {/each}
      </dl>
    </div>
  </section>

  <section aria-labelledby="own-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-x-16 gap-y-8 px-3 md:px-6 lg:grid-cols-[0.85fr_1.15fr]"
    >
      <div>
        <SectionIntro id="own-heading" title="Then count what matters to you.">
          Orders, sign-ups, jobs in a queue. Record it with the standard OpenTelemetry API and it
          shows up next to everything else, with no Orvo SDK to add.
        </SectionIntro>
        <TextLink href="/docs/opentelemetry/overview" class="mt-5">Read the setup guides</TextLink>
      </div>
      <CodeTabs {snippets} label="Language" />
    </div>
  </section>

  <DashboardsSection />

  <ProductClose
    slug="metrics-monitoring"
    heading="Questions about metrics"
    placement="metrics_cta"
    next={['alerting', 'deployment-tracking', 'distributed-tracing']}
    questions={[
      {
        question: 'Which metric types can I send?',
        answer:
          'Counters, gauges, and histograms with explicit buckets, over OTLP HTTP. Exponential histograms and summaries aren’t stored yet.'
      },
      {
        question: 'Can I monitor servers and containers too?',
        answer:
          'Yes. Orvo Agent reports CPU, memory, disk, and load from Linux hosts, and container metrics from your Collector work like any other metric.'
      },
      {
        question: 'Can I group by something other than service?',
        answer:
          'In the explorer, charts are always split by service. Dashboards can also group by host or environment, and put several metrics on one chart.'
      },
      {
        question: 'How do releases get on the charts?',
        answer:
          'Tell Orvo when you deploy, using the GitHub Action or one HTTP request from any CI. Each release then appears as a pin on the line.'
      }
    ]}
  />
</main>
