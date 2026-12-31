<script lang="ts">
  import MacCursor from '$lib/assets/mac-cursor.svg';
  import { cn } from '@repo/components';
  import * as Card from '@repo/components/ui/card';
  import { ChartContainer } from '@repo/components/ui/chart';
  import { IconTrendingDown, IconTrendingUp } from '@tabler/icons-svelte';
  import { Area, AreaChart, LinearGradient, Spline, type ChartState } from 'layerchart';

  const uid = $props.id();

  let {
    title,
    data,
    color = 'var(--color-primary)',
    areaOpacity = 0.44,
    valueFormatter = (v: number) => `${v}`,
    yDomain,
    yFormat,
    summaryValue,
    trend
  }: {
    title: string;
    data: { timestamp: Date; value: number }[];
    color?: string;
    areaOpacity?: number;
    valueFormatter?: (value: number) => string;
    yDomain?: [number | null, number | null];
    yFormat?: (value: number) => string;
    summaryValue: number;
    trend: { change: number; reverse?: boolean };
  } = $props();

  let chartContext = $state<ChartState<{ timestamp: Date; value: number }>>();
  const peak = $derived(
    data.reduce((highest, point) => (point.value > highest.value ? point : highest), data[0])
  );
  const peakX = $derived(
    chartContext && peak
      ? Number(chartContext.xScale(peak.timestamp)) + chartContext.padding.left
      : 0
  );
  const peakY = $derived(
    chartContext && peak ? Number(chartContext.yScale(peak.value)) + chartContext.padding.top : 0
  );
  /** Below and right of the pointer, like the product, unless that would run off the card. */
  const TOOLTIP_WIDTH = 146;
  let overlayWidth = $state(0);
  const tooltipFits = $derived(peakX + 14 + TOOLTIP_WIDTH <= overlayWidth + 12);
</script>

<Card.Root
  class="border-foreground/20 relative overflow-hidden shadow-xs select-none border ring-0"
>
  <Card.Header class="flex items-start justify-between">
    <Card.Title>{title}</Card.Title>

    <Card.Action class="flex flex-col gap-1 pt-1.5">
      <p class="text-right text-base leading-none font-semibold tracking-normal tabular-nums">
        {valueFormatter(summaryValue ?? data[data.length - 1]?.value ?? 0)}
      </p>
      <div class="flex items-end gap-0.5">
        <span
          class={cn(
            'inline-flex items-center gap-1 text-xs font-normal tabular-nums',
            trend.change === 0
              ? 'text-muted-foreground'
              : (trend.reverse ? trend.change < 0 : trend.change > 0)
                ? 'text-green-600'
                : 'text-destructive'
          )}
        >
          {#if trend.change > 0}
            <IconTrendingUp class="size-3" />
          {:else if trend.change < 0}
            <IconTrendingDown class="size-3" />
          {/if}
          {trend.change >= 0 ? '' : '-'}{Math.abs(trend.change).toFixed(1)}%
          <span class="text-muted-foreground">vs last period</span>
        </span>
      </div>
    </Card.Action>
  </Card.Header>
  <Card.Content class="p-0 pt-0">
    <div class="relative h-[190px] w-full px-3 pb-3">
      <ChartContainer
        config={{
          value: {
            label: title,
            color
          }
        }}
        class="pointer-events-none h-full w-full"
      >
        <AreaChart
          bind:context={chartContext}
          {data}
          x="timestamp"
          y="value"
          {yDomain}
          padding={{ top: 10, right: 12, bottom: 4, left: 42 }}
          axis={true}
          grid={{ x: false, y: true }}
          series={[
            {
              key: 'value',
              label: title,
              value: (row: { timestamp: Date; value: number }) => row.value,
              color: 'var(--color-value)'
            }
          ]}
          props={{
            yAxis: {
              format: yFormat,
              tickLabelProps: {
                style:
                  'font-weight: 600; font-family: var(--font-sans); font-variant-numeric: tabular-nums slashed-zero;',
                textAnchor: 'start',
                dx: -42
              }
            },
            xAxis: {
              tickLength: 8,
              tickSpacing: 60,
              format: (() => {
                const rangeHours =
                  data.length > 1
                    ? (data[data.length - 1].timestamp.getTime() - data[0].timestamp.getTime()) /
                      (1000 * 60 * 60)
                    : 0;

                if (rangeHours <= 4) {
                  return (d: Date) => d.getMinutes().toString().padStart(2, '0');
                }

                if (rangeHours <= 48) {
                  return (d: Date) => d.getHours().toString().padStart(2, '0');
                }

                return (d: Date) => d.getDate().toString().padStart(2, '0');
              })(),
              tickLabelProps: {
                style:
                  'font-weight: 600; font-family: var(--font-sans); font-variant-numeric: tabular-nums slashed-zero;',
                textAnchor: 'middle'
              }
            }
          }}
        >
          {#snippet marks({
            context
          }: {
            context: { series: { visibleSeries: { key: string }[] } };
          })}
            <LinearGradient id={`feature-chart-card-area-${uid}`} vertical={true}>
              {#snippet stopsContent()}
                <stop offset="0%" stop-color={color} stop-opacity={areaOpacity} />
                <stop offset="100%" stop-color={color} stop-opacity="0" />
              {/snippet}
            </LinearGradient>
            {#each context.series.visibleSeries as s (s.key)}
              <Area
                seriesKey={s.key}
                fill={`url(#feature-chart-card-area-${uid})`}
                fillOpacity={1}
              />
              <Spline seriesKey={s.key} strokeWidth={2} stroke="var(--color-value)" />
            {/each}
          {/snippet}
        </AreaChart>
      </ChartContainer>
      {#if chartContext && peak}
        <div
          bind:clientWidth={overlayWidth}
          class="pointer-events-none absolute inset-x-3 top-0 bottom-3"
          aria-hidden="true"
        >
          <span
            class="bg-card absolute size-2 -translate-1/2 rounded-full border-2"
            style={`left: ${peakX}px; top: ${peakY}px; border-color: ${color};`}
          ></span>
          <img
            src={MacCursor}
            alt=""
            width="32"
            height="32"
            class="absolute z-10 size-8 max-w-none"
            style={`left: ${peakX}px; top: ${peakY}px; transform: translate(-10px, -7px);`}
          />
          <div
            class="border-foreground/25 bg-background absolute grid min-w-36 gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl"
            style={`left: ${peakX}px; top: ${peakY}px; transform: translate(${tooltipFits ? '14px' : 'calc(-100% - 10px)'}, 14px);`}
          >
            <p class="font-medium">
              {peak.timestamp.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
            </p>
            <div class="flex items-center gap-2">
              <span class="size-2 rounded-xs" style={`background: ${color};`}></span>
              <span class="text-muted-foreground">{title}</span>
              <span class="ml-auto font-mono text-sm font-medium">{valueFormatter(peak.value)}</span
              >
            </div>
          </div>
        </div>
      {/if}
    </div>
  </Card.Content>
</Card.Root>
