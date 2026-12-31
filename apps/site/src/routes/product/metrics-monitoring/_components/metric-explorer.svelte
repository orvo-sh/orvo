<script lang="ts">
  import { Switch } from '@repo/components/ui/switch';
  import * as ToggleGroup from '@repo/components/ui/toggle-group';
  import { clock, minuteByMinute, MINUTES, SHIPPED } from '../../_components/checkout-hour';
  import LineChart from '../../_components/line-chart.svelte';

  type Shape = { usual: number; broken: number; jitter: number };
  type Metric = {
    name: string;
    label: string;
    max: Record<string, number>;
    format: (value: number) => string;
    measures: Record<string, Record<string, Shape>>;
  };
  const ms = (value: number) =>
    value >= 1000 ? `${(value / 1000).toFixed(1)}s` : `${Math.round(value)}ms`;
  const services = {
    'payments-service': 'var(--color-destructive)',
    'checkout-api': 'var(--color-primary)',
    'cart-service': 'color-mix(in oklab, var(--color-foreground) 55%, transparent)'
  } as const;
  const shape = (usual: number, broken: number, jitter: number): Shape => ({
    usual,
    broken,
    jitter
  });

  const metrics: Metric[] = [
    {
      name: '$request.error_rate',
      label: 'Error rate',
      max: { Average: 5 },
      format: (value) => `${value.toFixed(1)}%`,
      measures: {
        Average: {
          'payments-service': shape(0.42, 3.81, 0.1),
          'checkout-api': shape(0.42, 2.38, 0.08),
          'cart-service': shape(0.1, 0.1, 0.04)
        }
      }
    },
    {
      name: '$request.duration',
      label: 'Latency',
      max: { p50: 400, p95: 2000, p99: 2400 },
      format: ms,
      measures: {
        p50: {
          'payments-service': shape(118, 204, 7),
          'checkout-api': shape(142, 236, 8),
          'cart-service': shape(31, 31, 3)
        },
        p95: {
          'payments-service': shape(174, 1820, 14),
          'checkout-api': shape(192, 418, 12),
          'cart-service': shape(76, 76, 5)
        },
        p99: {
          'payments-service': shape(310, 1905, 24),
          'checkout-api': shape(355, 1880, 26),
          'cart-service': shape(128, 128, 9)
        }
      }
    },
    {
      name: '$request.count',
      label: 'Requests',
      max: { 'per minute': 600 },
      format: (value) => `${Math.round(value)}/min`,
      measures: {
        'per minute': {
          'payments-service': shape(196, 188, 9),
          'checkout-api': shape(442, 428, 15),
          'cart-service': shape(318, 322, 12)
        }
      }
    }
  ];
  const lessons: Record<string, string> = {
    'Error rate Average':
      'Payments and checkout climb together at 14:24. Cart doesn’t move, so it isn’t the whole site.',
    'Latency p50':
      'The typical request barely slowed down. Watch only the median and you’d miss this one.',
    'Latency p95':
      'One in twenty payments calls now takes about 1.8 seconds. That’s the connection pool running dry.',
    'Latency p99':
      'At the very slow end, checkout is as slow as payments, because it’s waiting on it.',
    'Requests per minute': 'Traffic is flat. The release caused this, not a rush of customers.'
  };

  let metricName = $state('$request.duration');
  let measure = $state('p95');
  let releases = $state(true);
  const metric = $derived(metrics.find(({ name }) => name === metricName)!);
  const max = $derived(metric.max[measure]!);
  const series = $derived(
    Object.entries(services).map(([name, color], seed) => {
      const { usual, broken, jitter } = metric.measures[measure]![name]!;
      return { name, color, values: minuteByMinute(usual, broken, jitter, seed + 1) };
    })
  );
  const pickMetric = (name: string) => {
    if (!name) return;
    const next = metrics.find((item) => item.name === name)!;
    // Set the measure first so the chart never asks a metric for one it doesn't have.
    const measures = Object.keys(next.measures);
    measure = measures.includes('p95') ? 'p95' : measures[0]!;
    metricName = name;
  };
</script>

<div
  class="border-foreground/20 bg-background overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
>
  <div class="flex flex-wrap items-center gap-x-6 gap-y-3 border-b p-4 md:px-6">
    <ToggleGroup.Root
      type="single"
      value={metricName}
      onValueChange={pickMetric}
      variant="outline"
      aria-label="Metric"
    >
      {#each metrics as item (item.name)}
        <ToggleGroup.Item value={item.name} class="h-10 px-3.5">{item.label}</ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>
    {#if Object.keys(metric.measures).length > 1}
      <ToggleGroup.Root
        type="single"
        value={measure}
        onValueChange={(value) => value && (measure = value)}
        variant="outline"
        aria-label="Measure"
      >
        {#each Object.keys(metric.measures) as item (item)}
          <ToggleGroup.Item value={item} class="h-10 px-3.5">{item}</ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
    {/if}
    <label class="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium lg:ml-auto">
      <Switch bind:checked={releases} />
      Show releases
    </label>
  </div>

  <div class="p-4 pt-5 md:p-6">
    <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
      <p class="font-mono text-sm font-medium">{metric.name}</p>
      <ul class="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {#each series as line (line.name)}
          <li class="flex items-center gap-2">
            <span class="h-0.5 w-4" style:background={line.color} aria-hidden="true"
            ></span>{line.name}
          </li>
        {/each}
      </ul>
    </div>
    <LineChart
      class="mt-6 h-72"
      label="{metric.label} by service from 14:00 to 15:00"
      {series}
      {max}
      ticks={[0, max / 4, max / 2, (max * 3) / 4, max]}
      format={metric.format}
      times={['14:00', '14:15', '14:30', '14:45', '15:00']}
      timeAt={clock}
      marker={releases ? { at: SHIPPED / (MINUTES - 1), label: 'payments v2.14.3' } : null}
    />
  </div>
  <p class="bg-muted/60 border-t px-4 py-4 text-base leading-relaxed md:px-6" aria-live="polite">
    {lessons[`${metric.label} ${measure}`]}
  </p>
</div>
<p class="text-muted-foreground mt-3 text-sm">
  Example data. The release was rolled back at 14:41.
</p>
