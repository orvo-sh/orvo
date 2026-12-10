<script lang="ts">
  import MacCursor from '$lib/assets/mac-cursor.svg';
  import { Card } from '@repo/components/ui/card';
  import { ChartContainer } from '@repo/components/ui/chart';
  import { IconArrowRight } from '@tabler/icons-svelte';
  import { Area, AreaChart, LinearGradient, Spline, type ChartState } from 'layerchart';

  const uid = $props.id();

  const errorRateData = [
    { timestamp: new Date('2026-07-01T10:00:00Z'), value: 0.38 },
    { timestamp: new Date('2026-07-01T10:05:00Z'), value: 0.42 },
    { timestamp: new Date('2026-07-01T10:10:00Z'), value: 0.4 },
    { timestamp: new Date('2026-07-01T10:15:00Z'), value: 0.44 },
    { timestamp: new Date('2026-07-01T10:20:00Z'), value: 0.41 },
    { timestamp: new Date('2026-07-01T10:25:00Z'), value: 0.43 },
    { timestamp: new Date('2026-07-01T10:30:00Z'), value: 0.45 },
    { timestamp: new Date('2026-07-01T10:35:00Z'), value: 1.05 },
    { timestamp: new Date('2026-07-01T10:40:00Z'), value: 1.82 },
    { timestamp: new Date('2026-07-01T10:45:00Z'), value: 2.28 },
    { timestamp: new Date('2026-07-01T10:50:00Z'), value: 2.4 },
    { timestamp: new Date('2026-07-01T10:55:00Z'), value: 2.34 }
  ];

  // Symmetric 5x5 GitHub-style identicon bitmaps (left 3 columns mirrored across columns 4 & 5)
  const releases = [
    {
      version: 'v2.14.3',
      sha: '9f82c1a',
      service: 'payments-api',
      environment: 'production',
      author: 'Alex Rivera',
      time: '12m ago',
      status: 'success',
      avatarColor: '#2563eb',
      identicon: [
        [1, 0, 1],
        [1, 1, 0],
        [0, 1, 1],
        [1, 0, 1],
        [0, 1, 0]
      ]
    },
    {
      version: 'v2.14.2',
      sha: '4a10bc9',
      service: 'checkout-api',
      environment: 'production',
      author: 'Maria Gomez',
      time: '3h ago',
      status: 'success',
      avatarColor: '#059669',
      identicon: [
        [0, 1, 1],
        [1, 1, 0],
        [1, 0, 1],
        [0, 1, 1],
        [1, 0, 0]
      ]
    },
    {
      version: 'v1.9.0',
      sha: '77de01a',
      service: 'web-frontend',
      environment: 'staging',
      author: 'Sam Chen',
      time: '5h ago',
      status: 'failed',
      avatarColor: '#d97706',
      identicon: [
        [1, 1, 0],
        [0, 1, 1],
        [1, 1, 0],
        [1, 0, 1],
        [0, 0, 1]
      ]
    }
  ] as const;

  let chartContext = $state<ChartState<{ timestamp: Date; value: number }>>();
  const deployPoint = errorRateData[7];
  const deployX = $derived(
    chartContext && deployPoint
      ? Number(chartContext.xScale(deployPoint.timestamp)) + chartContext.padding.left
      : 0
  );
  const deployY = $derived(
    chartContext && deployPoint
      ? Number(chartContext.yScale(deployPoint.value)) + chartContext.padding.top
      : 0
  );

  function identiconCells(rows: readonly (readonly number[])[]) {
    const cells: { x: number; y: number }[] = [];
    for (let y = 0; y < rows.length; y++) {
      const [c0, c1, c2] = rows[y];
      const mirrored = [c0, c1, c2, c1, c0];
      for (let x = 0; x < 5; x++) {
        if (mirrored[x] === 1) cells.push({ x: x + 1, y: y + 1 });
      }
    }
    return cells;
  }
</script>

<Card
  class="relative flex-1 gap-0 overflow-hidden p-0 shadow-none"
  data-testid="deployments-feature"
>
  <div class="flex flex-1 flex-col gap-3 p-5 pb-4">
    <div class="border-border bg-card overflow-hidden rounded-xl border select-none">
      <div class="flex items-center justify-between gap-2 px-3.5 pt-3 text-xs">
        <span class="text-secondary-foreground truncate font-medium">
          Error rate · payments-api
        </span>
        <span class="text-destructive shrink-0 font-mono tabular-nums">0.45% → 2.40%</span>
      </div>

      <div class="relative h-32 w-full px-2 pb-2">
        <ChartContainer
          config={{
            value: {
              label: 'Error rate',
              color: 'var(--color-destructive)'
            }
          }}
          class="pointer-events-none h-full w-full"
        >
          <AreaChart
            bind:context={chartContext}
            data={errorRateData}
            x="timestamp"
            y="value"
            yDomain={[0, 3]}
            padding={{ top: 10, right: 10, bottom: 4, left: 30 }}
            axis="y"
            grid={{ x: false, y: true }}
            series={[
              {
                key: 'value',
                label: 'Error rate',
                value: (row: { timestamp: Date; value: number }) => row.value,
                color: 'var(--color-value)'
              }
            ]}
            props={{
              yAxis: {
                format: (v: number) => `${Math.round(v)}%`,
                tickLabelProps: {
                  style:
                    'font-size: 12px; font-weight: 500; font-family: var(--font-sans); font-variant-numeric: tabular-nums;',
                  textAnchor: 'start',
                  dx: -30
                }
              }
            }}
          >
            {#snippet marks({
              context
            }: {
              context: { series: { visibleSeries: { key: string }[] } };
            })}
              <LinearGradient id={`deployments-card-area-${uid}`} vertical={true}>
                {#snippet stopsContent()}
                  <stop offset="0%" stop-color="var(--color-destructive)" stop-opacity={0.22} />
                  <stop offset="100%" stop-color="var(--color-destructive)" stop-opacity="0" />
                {/snippet}
              </LinearGradient>
              {#each context.series.visibleSeries as s (s.key)}
                <Area
                  seriesKey={s.key}
                  fill={`url(#deployments-card-area-${uid})`}
                  fillOpacity={1}
                />
                <Spline seriesKey={s.key} strokeWidth={2} stroke="var(--color-value)" />
              {/each}
            {/snippet}
          </AreaChart>
        </ChartContainer>

        {#if chartContext && deployPoint}
          <div class="pointer-events-none absolute inset-x-2 top-0 bottom-2" aria-hidden="true">
            <span
              class="border-primary/80 absolute border-l border-dashed"
              style={`left: ${deployX}px; top: ${chartContext.padding.top}px; bottom: ${chartContext.padding.bottom}px;`}
            ></span>
            <span
              class="bg-card border-primary absolute size-2.5 -translate-1/2 rounded-full border-2"
              style={`left: ${deployX}px; top: ${deployY}px;`}
            ></span>
            <img
              src={MacCursor}
              alt=""
              width="32"
              height="32"
              class="absolute z-10 size-8"
              style={`left: ${deployX}px; top: ${deployY}px; transform: translate(-9px, -2px);`}
            />
            <div
              class="border-foreground/25 bg-background absolute z-20 grid min-w-44 gap-1 rounded-lg border px-2.5 py-2 text-xs shadow-xl"
              style={`left: ${deployX}px; top: ${Math.max(8, deployY - 52)}px; transform: translateX(calc(-100% - 10px));`}
            >
              <div class="flex items-center gap-1.5">
                <span class="bg-primary size-2 shrink-0 rounded-xs"></span>
                <span class="text-foreground font-medium">v2.14.3</span>
                <span class="text-muted-foreground ml-auto font-mono">9f82c1a</span>
              </div>
              <p class="text-muted-foreground">payments-api · production</p>
              <div class="flex items-center gap-2 pt-0.5">
                <span class="text-muted-foreground">Error rate</span>
                <span class="text-destructive ml-auto font-mono font-medium tabular-nums">
                  +1.95%
                </span>
              </div>
            </div>
          </div>
        {/if}
      </div>
    </div>

    <div class="border-border bg-card divide-y rounded-xl border select-none">
      {#each releases as release (release.version)}
        <div class="flex items-center gap-2.5 px-3.5 py-2.5 text-xs">
          <svg
            viewBox="0 0 7 7"
            class="border-border size-7 shrink-0 rounded-full border"
            aria-hidden="true"
          >
            <rect width="7" height="7" fill="#f0f2f5" />
            {#each identiconCells(release.identicon) as cell (`${cell.x}-${cell.y}`)}
              <rect x={cell.x} y={cell.y} width="1" height="1" fill={release.avatarColor} />
            {/each}
          </svg>

          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex items-center gap-1.5">
              <span class="text-foreground font-medium">{release.version}</span>
              <span class="text-muted-foreground font-mono">{release.sha}</span>
              <span class="text-secondary-foreground truncate">{release.service}</span>
            </div>
            <p class="text-muted-foreground truncate">
              {release.author} · {release.environment}
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <span
              class={`size-1.5 rounded-full ${release.status === 'success' ? 'bg-emerald-500' : 'bg-destructive'}`}
            ></span>
            <span class="text-muted-foreground tabular-nums">{release.time}</span>
          </div>
        </div>
      {/each}
    </div>
  </div>

  <div class="relative px-5 pt-0 pb-5">
    <h2 class="text-secondary-foreground text-lg font-medium">Deployments</h2>
    <p class="text-muted-foreground mt-1.5 max-w-[86%] text-base leading-relaxed">
      Record releases from GitHub Actions or any CI/CD pipeline, annotate charts, and compare
      before and after performance.
      <a
        href="/docs/product/deployments"
        class="text-foreground inline-flex items-center text-base underline underline-offset-4"
      >
        Explore deployments <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>
</Card>
