<script lang="ts">
  import Metrics from '$lib/assets/product/metrics.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import { GolangIcon } from '@repo/components/icons/golang';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PythonIcon } from '@repo/components/icons/python';
  import { Card } from '@repo/components/ui/card';
  import DashboardsSection from '../../(home)/_components/dashboards-section.svelte';
  import { minuteByMinute } from '../_components/checkout-hour';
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

  // Checkout during the same hour as the explorer above.
  const derived = [
    {
      name: 'Requests',
      metric: '$request.count',
      value: '428/min',
      color: 'var(--color-chart-2)',
      max: 560,
      values: minuteByMinute(442, 428, 18, 3)
    },
    {
      name: 'Errors',
      metric: '$request.error_count',
      value: '10/min',
      color: 'var(--color-destructive)',
      max: 13,
      values: minuteByMinute(1.9, 10.2, 0.6, 5)
    },
    {
      name: 'Error rate',
      metric: '$request.error_rate',
      value: '2.38%',
      color: 'var(--color-destructive)',
      max: 3,
      values: minuteByMinute(0.42, 2.38, 0.1, 2)
    },
    {
      name: 'Latency',
      metric: '$request.duration',
      value: '418 ms',
      color: 'var(--color-primary)',
      max: 520,
      values: minuteByMinute(192, 418, 14, 4)
    }
  ].map((item) => {
    // Up to the middle of the incident, where the value on the card was read.
    const values = item.values.slice(0, 40);
    const line = values
      .map(
        (value, i) => `${((i / 39) * 200).toFixed(1)},${(60 - (value / item.max) * 60).toFixed(1)}`
      )
      .join(' ');
    return { ...item, line };
  });
  const snippets = [
    {
      label: 'Node.js',
      icon: NodejsIcon,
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
      icon: PythonIcon,
      code: `from opentelemetry import metrics

meter = metrics.get_meter("checkout")
paid = meter.create_counter("orders.paid")

def checkout(order):
    charge(order)
    «paid.add(1, {"plan": order.plan})»`
    },
    {
      label: 'Go',
      icon: GolangIcon,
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
  description="Chart request rates, errors, latency, and your own OpenTelemetry metrics by service, with your deployments marked on every chart."
/>

<main>
  <ProductHero
    title="Know what changed, and when."
    intro="Metrics monitoring for OpenTelemetry. Chart performance and custom metrics by service, with your deployments marked along the way."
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
      <SectionIntro id="explore-heading" title="Compare your services side by side.">
        Choose a metric and how to measure it. Orvo charts every service that reports it, so you can
        see which ones changed and which didn’t.
      </SectionIntro>
      <div class="mt-9"><MetricExplorer /></div>
    </div>
  </section>

  <section aria-labelledby="derived-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="derived-heading" title="Get request metrics from your traces.">
        If you send traces, Orvo calculates these four for you. Chart them, add them to a dashboard,
        or set an alert.
      </SectionIntro>
      <ul class="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {#each derived as item, i (item.metric)}
          <li>
            <Card class="border-foreground/20 gap-0 overflow-hidden border p-0 shadow-none ring-0">
              <div class="p-5 pb-3">
                <h3 class="text-secondary-foreground text-lg font-medium">{item.name}</h3>
                <p class="text-muted-foreground font-mono text-[0.8rem]">{item.metric}</p>
                <p class="mt-3 text-2xl leading-none font-medium tracking-tight tabular-nums">
                  {item.value}
                </p>
              </div>
              <svg
                viewBox="0 0 200 60"
                preserveAspectRatio="none"
                class="h-20 w-full"
                fill="none"
                aria-hidden="true"
              >
                <linearGradient id="derived-{i}" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stop-color={item.color} stop-opacity="0.35" />
                  <stop offset="1" stop-color={item.color} stop-opacity="0" />
                </linearGradient>
                <polygon points="0,60 {item.line} 200,60" fill="url(#derived-{i})" />
                <polyline
                  points={item.line}
                  stroke={item.color}
                  stroke-width="2"
                  stroke-linejoin="round"
                  vector-effect="non-scaling-stroke"
                />
              </svg>
            </Card>
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <section aria-labelledby="own-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-x-16 gap-y-8 px-3 md:px-6 lg:grid-cols-[0.85fr_1.15fr]"
    >
      <div>
        <SectionIntro id="own-heading" title="Track the numbers your business runs on.">
          Record orders, sign-ups, or queue depth with the standard OpenTelemetry API. They appear
          next to everything else, without an Orvo SDK.
        </SectionIntro>
        <TextLink href="/docs/opentelemetry/overview" class="mt-5">Explore OpenTelemetry</TextLink>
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
        question: 'Do I need to set up metrics if I already send traces?',
        answer:
          'Not for the basics. Orvo calculates request count, errors, error rate, and latency from your traces. Add your own metrics when you want to track something else.'
      },
      {
        question: 'Which types of metrics can I send?',
        answer:
          'Counters, gauges, and histograms with explicit buckets. Exponential histograms and summaries aren’t supported yet.'
      },
      {
        question: 'Can I send Prometheus metrics?',
        answer:
          'Yes, through an OpenTelemetry Collector. Its Prometheus receiver can scrape your existing endpoints and forward the results to Orvo over OTLP. Summary metrics aren’t stored yet.'
      },
      {
        question: 'Can I monitor servers and containers?',
        answer:
          'Yes. Orvo Agent reports CPU, memory, disk, and load from your Linux hosts. You can also send container metrics from your Collector.'
      },
      {
        question: 'Does high cardinality cost more?',
        answer:
          'There’s no separate charge for the number of series. You pay for the telemetry you send by the gigabyte, so more attributes only matter as far as they add to that.'
      },
      {
        question: 'How do deployments get on my charts?',
        answer:
          'Record them with our GitHub Action or one HTTP request from any CI/CD pipeline. Each deployment then appears as a marker on your charts.'
      }
    ]}
  />
</main>
