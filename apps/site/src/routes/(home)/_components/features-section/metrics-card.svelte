<script lang="ts">
  import * as Card from '@repo/components/ui/card';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import MetricsChartCard from './metrics-chart-card.svelte';

  const latencyData = [
    { timestamp: new Date('2026-07-01T12:00:00Z'), value: 198 },
    { timestamp: new Date('2026-07-01T12:05:00Z'), value: 208 },
    { timestamp: new Date('2026-07-01T12:10:00Z'), value: 232 },
    { timestamp: new Date('2026-07-01T12:15:00Z'), value: 246 },
    { timestamp: new Date('2026-07-01T12:20:00Z'), value: 198 },
    { timestamp: new Date('2026-07-01T12:25:00Z'), value: 184 }
  ];

  const errorRateData = [
    { timestamp: new Date('2026-07-01T12:00:00Z'), value: 0.34 },
    { timestamp: new Date('2026-07-01T12:05:00Z'), value: 0.46 },
    { timestamp: new Date('2026-07-01T12:10:00Z'), value: 0.52 },
    { timestamp: new Date('2026-07-01T12:15:00Z'), value: 0.61 },
    { timestamp: new Date('2026-07-01T12:20:00Z'), value: 0.74 },
    { timestamp: new Date('2026-07-01T12:25:00Z'), value: 0.82 }
  ];
</script>

<Card.Root
  class="border-foreground/20 from-card to-background relative aspect-square justify-between gap-0 overflow-hidden bg-linear-to-b p-0 shadow-none md:col-span-6 border ring-0"
>
  <div class="relative p-5 pb-0">
    <h2 class="text-secondary-foreground flex items-center gap-2 text-lg font-medium">Metrics</h2>
    <p class="text-muted-foreground mt-1.5 max-w-[84%] text-base leading-relaxed">
      Query performance and custom metrics, compare behaviour over time, and spot unexpected
      changes. <a
        href="/docs/product/metrics"
        target="_blank"
        class="text-foreground inline-flex items-center text-base underline underline-offset-4"
      >
        Explore metrics <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>

  <div class="relative px-5 pt-4 pb-5">
    <div class="relative min-h-[21rem]">
      <div class="absolute top-0 right-2 z-20 w-[90%]">
        <MetricsChartCard
          title="Latency"
          data={latencyData}
          summaryValue={184}
          trend={{ change: 12.4, reverse: true }}
          valueFormatter={(value) => `${Math.round(value)} ms`}
          yDomain={[0, 260]}
          yFormat={(value) => `${Math.round(value)}ms`}
        />
      </div>

      <div class="absolute bottom-0 left-2 z-10 w-[90%] translate-y-[6%] -rotate-6">
        <MetricsChartCard
          title="Error rate"
          data={errorRateData}
          summaryValue={0.82}
          trend={{ change: 18.6 }}
          color="var(--destructive)"
          areaOpacity={0.12}
          valueFormatter={(value) => `${value.toFixed(2)}%`}
          yDomain={[0, 1]}
          yFormat={(value) => `${value.toFixed(1)}%`}
        />
      </div>
    </div>
  </div>
</Card.Root>
