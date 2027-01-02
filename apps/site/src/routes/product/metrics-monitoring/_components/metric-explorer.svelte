<script lang="ts">
  import { cn } from '@repo/components';
  import { Button } from '@repo/components/ui/button';
  import * as Select from '@repo/components/ui/select';
  import { IconRocket, IconSearch } from '@tabler/icons-svelte';
  import { clock, minuteByMinute, MINUTES, SHIPPED } from '../../_components/checkout-hour';
  import LineChart from '../../_components/line-chart.svelte';

  type Shape = [usual: number, broken: number, jitter: number];
  type Metric = {
    format: (value: number) => string;
    max: Record<string, number>;
    /** One shape for each service, for each way of measuring the metric. */
    measures: Record<string, Shape[]>;
  };
  const services = ['payments-service', 'checkout-api', 'cart-service'];
  /** Blue for the service that shipped, then the next colours along. */
  const colors = ['var(--color-primary)', 'var(--color-amber-500)', 'var(--color-chart-2)'];

  const ms = (value: number) =>
    value >= 1000 ? `${(value / 1000).toFixed(1)}s` : `${Math.round(value)}ms`;
  const percent = (value: number) => `${value.toFixed(1)}%`;
  const whole = (value: number) => `${Math.round(value)}`;

  const metrics: Record<string, Metric> = {
    '$request.count': {
      format: whole,
      max: { 'Events per minute': 600 },
      measures: {
        'Events per minute': [
          [196, 188, 9],
          [442, 428, 15],
          [318, 322, 12]
        ]
      }
    },
    '$request.duration': {
      format: ms,
      max: { 'Median (p50)': 400, '95th percentile (p95)': 2000, '99th percentile (p99)': 2400 },
      measures: {
        'Median (p50)': [
          [118, 204, 7],
          [142, 236, 8],
          [31, 31, 3]
        ],
        '95th percentile (p95)': [
          [174, 1820, 14],
          [192, 418, 12],
          [76, 76, 5]
        ],
        '99th percentile (p99)': [
          [310, 1905, 24],
          [355, 1880, 26],
          [128, 128, 9]
        ]
      }
    },
    '$request.error_rate': {
      format: percent,
      max: { Average: 4 },
      measures: {
        Average: [
          [0.42, 3.81, 0.07],
          [0.42, 2.38, 0.06],
          [0.1, 0.1, 0.04]
        ]
      }
    },
    'db.client.connection.usage': {
      format: whole,
      max: { Average: 24, Highest: 24 },
      measures: {
        Average: [
          [7, 19.8, 0.8],
          [5, 5, 0.6],
          [3, 3, 0.5]
        ],
        Highest: [
          [10, 20, 0.4],
          [8, 8, 0.5],
          [5, 5, 0.4]
        ]
      }
    }
  };

  let name = $state('$request.duration');
  let measure = $state('95th percentile (p95)');
  let deploys = $state(true);
  let search = $state('');

  const metric = $derived(metrics[name]!);
  const measures = $derived(Object.keys(metric.measures));
  const max = $derived(metric.max[measure]!);
  const series = $derived(
    services.map((service, i) => ({
      name: service,
      color: colors[i]!,
      fill: true,
      values: minuteByMinute(...metric.measures[measure]![i]!, i + 1).map((value) =>
        Math.min(value, max)
      )
    }))
  );
  const listed = $derived(
    Object.keys(metrics).filter((item) => item.includes(search.trim().toLowerCase()))
  );
  const pick = (next: string) => {
    // Set the measure first so the chart never asks a metric for one it doesn't have.
    const options = Object.keys(metrics[next]!.measures);
    measure = options.find((option) => option.includes('p95')) ?? options[0]!;
    name = next;
  };
</script>

<div
  class="border-foreground/20 bg-background grid grid-cols-1 overflow-hidden rounded-xl border lg:grid-cols-[17.5rem_minmax(0,1fr)]"
>
  <div class="border-b lg:border-r lg:border-b-0">
    <div class="relative border-b px-3 py-2.5">
      <IconSearch
        class="text-muted-foreground pointer-events-none absolute top-1/2 left-6 size-3.5 -translate-y-1/2"
        aria-hidden="true"
      />
      <input
        bind:value={search}
        placeholder="Search metrics"
        aria-label="Search metrics"
        class="border-input placeholder:text-muted-foreground focus-visible:ring-ring/40 h-9 w-full rounded-md border bg-transparent pr-3 pl-9 text-sm outline-none focus-visible:ring-3 max-md:text-base"
      />
    </div>
    <ul class="max-lg:flex max-lg:overflow-x-auto">
      {#each listed as item (item)}
        <li class="max-lg:shrink-0 lg:border-b">
          <button
            type="button"
            aria-pressed={item === name}
            onclick={() => pick(item)}
            class={cn(
              'hover:bg-muted/40 focus-visible:ring-ring/50 w-full cursor-pointer px-4 py-2.5 text-left text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-inset',
              item === name && 'bg-muted/60'
            )}>{item}</button
          >
        </li>
      {:else}
        <li class="text-muted-foreground px-4 py-6 text-sm">No metrics match this search yet.</li>
      {/each}
    </ul>
  </div>

  <div class="min-w-0">
    <div class="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5">
      <p class="text-sm font-medium">{name}</p>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant={deploys ? 'secondary' : 'outline'}
          size="sm"
          aria-pressed={deploys}
          onclick={() => (deploys = !deploys)}
        >
          <IconRocket data-slot="button-icon" /> Deploys (1)
        </Button>
        {#if measures.length > 1}
          <Select.Root type="single" bind:value={measure}>
            <Select.Trigger size="sm" aria-label="Aggregation">{measure}</Select.Trigger>
            <Select.Content align="end">
              {#each measures as item (item)}<Select.Item value={item} label={item} />{/each}
            </Select.Content>
          </Select.Root>
        {/if}
      </div>
    </div>
    <div class="p-4">
      <ul class="text-muted-foreground flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {#each series as line (line.name)}
          <li class="flex items-center gap-2">
            <span class="size-2 rounded-xs" style:background={line.color} aria-hidden="true"
            ></span>{line.name}
          </li>
        {/each}
      </ul>
      <LineChart
        class="mt-6 h-72"
        label="{name} by service from 14:00 to 15:00"
        {series}
        {max}
        ticks={[0, max / 4, max / 2, (max * 3) / 4, max]}
        format={metric.format}
        times={['14:00', '14:15', '14:30', '14:45', '15:00']}
        timeAt={clock}
        marker={deploys
          ? { at: SHIPPED / (MINUTES - 1), version: 'v2.14.3', service: 'payments-service' }
          : null}
      />
    </div>
  </div>
</div>
