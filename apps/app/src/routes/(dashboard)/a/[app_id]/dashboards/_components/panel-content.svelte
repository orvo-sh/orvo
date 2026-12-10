<script lang="ts">
  import PanelTooltip from "./panel-tooltip.svelte";
  import { untrack } from "svelte";
  import { getDashboardPanelDataQuery } from "$lib/api/dashboards.remote";
  import { timePresetLabels } from "$lib/core/time-filter";
  import type { DashboardPanel } from "$lib/dashboards/schema";
  import {
    getPanelMeasureLabel,
    getPanelTrendDirection,
    getPanelSeriesColors,
  } from "$lib/dashboards/presentation";
  import SeverityCell from "../../logs/_components/severity-cell.svelte";
  import PanelState from "./panel-state.svelte";
  import { IconTrendingUp, IconTrendingDown } from "@tabler/icons-svelte";
  import {
    formatDashboardValue,
    getPanelComparison,
  } from "$lib/dashboards/format";
  import * as Tooltip from "@repo/components/ui/tooltip";
  import { dashboardTimeRanges } from "$lib/dashboards/schema";
  import {
    ChartContainer,
    ChartTooltip,
    type ChartConfig,
  } from "@repo/components/ui/chart";
  import { Button } from "@repo/components/ui/button";
  import { Spinner } from "@repo/components/ui/spinner";
  import * as Table from "@repo/components/ui/table";
  import { AreaChart, Points, Spline } from "layerchart";
  import type { DeploymentMarker } from "$lib/deployments/cluster-markers";
  import DeploymentMarkersLines from "../../_components/deployment-markers-lines.svelte";
  import DeploymentMarkersPins from "../../_components/deployment-markers-pins.svelte";
  import PanelRadialChart from "./panel-radial-chart.svelte";
  let {
    panel,
    loadPanelData,
    timeRange,
    refresh = 0,
    endAt,
    editing = false,
    deploymentMarkers = [],
    appId = "",
  }: {
    panel: DashboardPanel;
    loadPanelData: (
      input: Parameters<typeof getDashboardPanelDataQuery>[0],
      signal: AbortSignal,
    ) => Promise<Awaited<ReturnType<typeof getDashboardPanelDataQuery>>>;
    timeRange: (typeof dashboardTimeRanges)[number];
    refresh?: number;
    endAt?: string;
    editing?: boolean;
    deploymentMarkers?: DeploymentMarker[];
    appId?: string;
  } = $props();
  let result = $state<Awaited<
    ReturnType<typeof getDashboardPanelDataQuery>
  > | null>(null);
  let loading = $state(true);
  let failed = $state(false);
  let retry = $state(0);
  let lastRefresh = 0;
  let lastRetry = 0;
  const configKey = $derived(
    JSON.stringify({
      source: panel.source,
      measure: panel.measure,
      aggregation: panel.aggregation,
      metricName: panel.metricName,
      service: panel.service,
      environment: panel.environment,
      groupBy: panel.groupBy,
      model: panel.model,
      provider: panel.provider,
      traceScope: panel.traceScope,
      metricState: panel.metricState,
      metricTransform: panel.metricTransform,
      status: panel.status,
      unit: panel.unit,
      visualization: panel.visualization,
      gaugeMin: panel.gaugeMin,
      gaugeMax: panel.gaugeMax,
    }),
  );
  $effect(() => {
    const config = JSON.parse(configKey);
    const time = timeRange;
    const queryEnd = endAt;
    const refreshVersion = refresh;
    const retryVersion = retry;
    const fresh = refreshVersion !== lastRefresh || retryVersion !== lastRetry;
    if (
      config.visualization === "text" ||
      (config.source === "metrics" && !config.metricName)
    ) {
      result = null;
      loading = false;
      return;
    }
    const controller = new AbortController();
    let active = true;
    loading = true;
    const timer = setTimeout(
      async () => {
        try {
          lastRefresh = refreshVersion;
          lastRetry = retryVersion;
          const next = await loadPanelData(
            {
              panel: {
                ...config,
                id: "query",
                title: "Panel",
                x: 0,
                y: 0,
                w: 12,
                h: 6,
                text: "",
              },
              timeRange: time,
              endAt: queryEnd,
              fresh,
              live: true,
            },
            controller.signal,
          );
          if (active) {
            if (next.success) {
              result = next;
              failed = false;
            } else {
              failed = true;
              if (!result?.success) result = next;
            }
          }
        } catch {
          if (active) {
            failed = true;
          }
        } finally {
          if (active) loading = false;
        }
      },
      untrack(() => (editing ? 250 : 0)),
    );
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  });
  const data = $derived(result?.success ? result.data : null);
  const colors = $derived(
    panel.visualization === "bar" &&
      !["status", "severity", "http_status"].includes(panel.groupBy)
      ? (data?.series ?? []).map(() => "var(--color-primary)")
      : getPanelSeriesColors(
          (data?.series ?? []).map((series) => series.name),
          panel.groupBy,
        ),
  );
  const chartConfig = $derived<ChartConfig>(
    Object.fromEntries(
      (data?.series ?? []).map((series, index) => [
        `series${index}`,
        { label: series.name, color: colors[index % colors.length] },
      ]),
    ),
  );
  const chartData = $derived(
    (data?.series[0]?.buckets ?? []).map((bucket, index) => ({
      timestamp: new Date(bucket.time),
      ...Object.fromEntries(
        (data?.series ?? []).map((series, i) => [
          `series${i}`,
          series.buckets[index]?.value ?? null,
        ]),
      ),
    })),
  );
  const isolatedPoints = (key: string) =>
    chartData.filter(
      (point, index, points) =>
        typeof (point as Record<string, unknown>)[key] === "number" &&
        (points[index - 1] as Record<string, unknown> | undefined)?.[key] ==
          null &&
        (points[index + 1] as Record<string, unknown> | undefined)?.[key] ==
          null,
    );
  const formatValue = (value: number | null) =>
    formatDashboardValue(value, data?.unit ?? "");
  const yDomain = $derived.by(() => {
    const values = (data?.series ?? []).flatMap((series) =>
      series.buckets.flatMap((bucket) =>
        bucket.value === null ? [] : [bucket.value],
      ),
    );
    return [
      Math.min(0, ...values),
      data?.unit === "%" ? Math.max(100, ...values) : null,
    ] as [number | null, number | null];
  });
  const panelMarkers = $derived(
    ["traces", "metrics", "logs", "ai"].includes(panel.source)
      ? deploymentMarkers.filter(
          (marker) =>
            (!panel.service || marker.service === panel.service) &&
            (!panel.environment || marker.environment === panel.environment),
        )
      : [],
  );
</script>

<div
  class="@container relative flex h-full min-h-0 min-w-0 flex-col"
  aria-busy={loading}
>
  {#if panel.visualization === "text"}
    <div
      class="overflow-auto px-3 pb-3 text-sm leading-6 whitespace-pre-wrap text-foreground"
    >
      {panel.text || "Add a note in panel settings."}
    </div>
  {:else if panel.source === "metrics" && !panel.metricName}
    <PanelState
      title="Choose a metric"
      description="Select a metric in panel settings to preview its data."
    />
  {:else if loading && !data}
    <PanelState loading title="Loading panel" />
  {:else if !data && (failed || (result && !result.success))}
    <PanelState
      error
      title={result && !result.success
        ? result.error
        : "Could not load panel data"}
    >
      <Button
        size="sm"
        variant="link"
        data-panel-action
        class="h-auto p-0 text-sm"
        onclick={() => retry++}>Retry</Button
      >
    </PanelState>
  {:else if !data || (!data.logs.length && !data.series.some((series) => series.value !== null || series.buckets.some((bucket) => bucket.value !== null)))}
    <PanelState
      title={panel.source === "heartbeats"
        ? "No monitors configured"
        : "No data in this time range"}
      description={panel.source === "heartbeats"
        ? undefined
        : "Try a wider time range or check this panel’s filters."}
    />
  {:else if panel.visualization === "stat"}
    <div
      class="panel-scroll flex min-h-0 flex-1 flex-wrap content-center items-center gap-x-6 gap-y-3 overflow-auto px-3 pb-3"
      data-testid="panel-stat-values"
    >
      {#each data.series as series (series.name)}
        <div class="min-w-0">
          <Tooltip.Root>
            <Tooltip.Trigger
              class="max-w-full text-left"
              aria-label={`${series.name}: ${formatDashboardValue(series.value, data.unit, false)}`}
            >
              <span
                class="block text-lg leading-tight font-semibold break-words text-foreground tabular-nums"
                >{formatValue(series.value)}</span
              >
            </Tooltip.Trigger>
            <PanelTooltip
              >{series.name !== "All"
                ? `${series.name}: `
                : ""}{formatDashboardValue(
                series.value,
                data.unit,
                false,
              )}</PanelTooltip
            >
          </Tooltip.Root>
          {#if data.series.length > 1}<p
              class="mt-1 truncate text-xs text-muted-foreground"
              title={series.name}
            >
              {series.name}
            </p>{/if}
        </div>
      {/each}
    </div>
  {:else if panel.visualization === "donut" || panel.visualization === "gauge"}
    <PanelRadialChart
      {panel}
      series={data.series}
      {colors}
      {chartConfig}
      {formatValue}
      unit={data.unit}
      total={data.total}
      seriesCount={data.seriesCount}
    />
  {:else if panel.visualization === "logs"}
    <div
      class="panel-scroll @container/logs min-h-0 flex-1 overflow-auto pb-2"
      tabindex="0"
      role="region"
      aria-label={`${panel.title} rows`}
      data-testid="panel-logs"
    >
      <Table.Root class="table-fixed text-xs">
        <Table.Caption class="sr-only">{panel.title}</Table.Caption>
        <colgroup>
          <col class="w-18 @min-[28rem]/logs:w-21" />
          <col class="w-18" />
          <col class="hidden w-36 @min-[44rem]/logs:table-column" />
          <col />
        </colgroup>
        <Table.Header class="sr-only">
          <Table.Row>
            <Table.Head>Time</Table.Head>
            <Table.Head>Severity</Table.Head>
            <Table.Head class="hidden @min-[44rem]/logs:table-cell"
              >Service</Table.Head
            >
            <Table.Head>Message</Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each data.logs as log, index (`${log.time}-${index}`)}
            <Table.Row class="border-border/60 hover:bg-muted/50">
              <Table.Cell
                class="w-18 py-2 pr-1 pl-3 font-mono text-xs text-muted-foreground tabular-nums @min-[28rem]/logs:w-21"
              >
                <time
                  datetime={log.time}
                  title={new Date(log.time).toLocaleString()}
                >
                  <span class="@min-[28rem]/logs:hidden"
                    >{new Date(log.time).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false,
                    })}</span
                  >
                  <span class="hidden @min-[28rem]/logs:inline"
                    >{new Date(log.time).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                      hour12: false,
                    })}</span
                  >
                </time>
              </Table.Cell>
              <Table.Cell
                class="w-18 px-1 py-2 align-middle [&>div]:m-0 [&>div]:w-auto [&>div>span:last-child]:w-auto"
              >
                <SeverityCell severityNumber={0} severityText={log.severity} />
              </Table.Cell>
              <Table.Cell
                class="hidden w-36 px-2 py-2 font-mono text-xs text-muted-foreground @min-[44rem]/logs:table-cell"
              >
                <span class="block truncate" title={log.service}
                  >{log.service || "—"}</span
                >
              </Table.Cell>
              <Table.Cell class="min-w-0 py-2 pr-3 pl-2">
                <Tooltip.Root>
                  <Tooltip.Trigger
                    class="block w-full min-w-0 truncate text-left font-mono text-xs leading-5 text-secondary-foreground"
                  >
                    {log.message || "Empty log body"}
                  </Tooltip.Trigger>
                  <PanelTooltip
                    class="max-h-64 max-w-[min(32rem,calc(100vw-2rem))] overflow-auto"
                  >
                    <p class="mb-1 text-xs text-muted-foreground">
                      {log.service || "Unknown service"} · {new Date(
                        log.time,
                      ).toLocaleString()}
                    </p>
                    <p
                      class="font-mono text-xs break-words whitespace-pre-wrap"
                    >
                      {log.message || "Empty log body"}
                    </p>
                  </PanelTooltip>
                </Tooltip.Root>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </div>
  {:else if panel.visualization === "table"}
    <div
      class="panel-scroll min-h-0 flex-1 overflow-auto pb-3"
      tabindex="0"
      role="region"
      aria-label={`${panel.title} rows`}
    >
      <Table.Root class="table-fixed">
        <colgroup><col class="w-3/4" /><col class="w-1/4" /></colgroup>
        <Table.Caption class="sr-only">{panel.title}</Table.Caption>
        <Table.Header class="sr-only">
          <Table.Row
            ><Table.Head
              class="w-2/3 pl-3 text-xs font-medium text-muted-foreground"
              >{panel.groupBy === "endpoint"
                ? "Endpoint"
                : panel.groupBy === "service"
                  ? "Service"
                  : panel.groupBy === "model"
                    ? "Model"
                    : panel.groupBy === "provider"
                      ? "Provider"
                      : panel.groupBy === "status"
                        ? "Status"
                        : panel.groupBy === "host"
                          ? "Host"
                          : panel.groupBy === "severity"
                            ? "Severity"
                            : panel.groupBy === "http_status"
                              ? "HTTP status"
                              : "Series"}</Table.Head
            ><Table.Head
              class="pr-3 text-right text-xs font-medium text-muted-foreground"
              >{getPanelMeasureLabel(panel)}</Table.Head
            ></Table.Row
          >
        </Table.Header>
        <Table.Body>
          {#each data.series as series (series.name)}
            <Table.Row class="border-0 even:bg-muted/40 hover:bg-muted/60">
              <Table.Cell class="py-2.5 pl-3">
                <Tooltip.Root
                  ><Tooltip.Trigger class="block max-w-full truncate text-left"
                    >{series.name}</Tooltip.Trigger
                  ><PanelTooltip>{series.name}</PanelTooltip></Tooltip.Root
                >
              </Table.Cell>
              <Table.Cell
                class="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums"
                title={formatDashboardValue(series.value, data.unit, false)}
                >{formatValue(series.value)}</Table.Cell
              >
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </div>
  {:else if panel.visualization === "bar"}
    <div
      class="panel-scroll min-h-0 flex-1 space-y-1.5 overflow-auto px-3 pb-3"
      tabindex="0"
      role="region"
      aria-label={`${panel.title} ranking`}
    >
      {#each data.series as series, index (series.name)}
        <Tooltip.Root>
          <Tooltip.Trigger
            class="relative block w-full overflow-hidden rounded-md bg-muted/25 px-2.5 py-2 text-left hover:bg-muted/50"
            aria-label={`${series.name}: ${formatDashboardValue(series.value, data.unit, false)}`}
          >
            <span
              class="relative z-10 flex min-w-0 items-center justify-between gap-4 text-sm"
              ><span class="min-w-0 truncate text-foreground"
                >{series.name}</span
              ><span class="shrink-0 tabular-nums"
                >{formatValue(series.value)}</span
              ></span
            >
            <span
              class="pointer-events-none absolute inset-0"
              aria-hidden="true"
              ><span
                class="absolute inset-y-0 block rounded-md opacity-10"
                style:left={data.series.some((item) => (item.value ?? 0) < 0)
                  ? `${(series.value ?? 0) < 0 ? 50 - (Math.abs(series.value ?? 0) / Math.max(Number.EPSILON, ...data.series.map((item) => Math.abs(item.value ?? 0)))) * 50 : 50}%`
                  : "0%"}
                style:background={colors[index % colors.length]}
                style:width={`${Math.min(100, (Math.abs(series.value ?? 0) / Math.max(Number.EPSILON, ...data.series.map((item) => Math.abs(item.value ?? 0)))) * (data.series.some((item) => (item.value ?? 0) < 0) ? 50 : 100))}%`}
              ></span></span
            >
          </Tooltip.Trigger>
          <PanelTooltip
            >{series.name}: {formatDashboardValue(
              series.value,
              data.unit,
              false,
            )}</PanelTooltip
          >
        </Tooltip.Root>
      {/each}
    </div>
  {:else}
    <div
      class="min-h-0 min-w-0 flex-1 px-2 pb-2"
      data-testid="panel-time-series"
    >
      <ChartContainer config={chartConfig} class="h-full w-full">
        <AreaChart
          data={chartData}
          x="timestamp"
          {yDomain}
          padding={{
            top: 12,
            right: 36,
            bottom: 24,
            left: ["bytes", "By", "bytes/s", "By/s"].includes(data.unit)
              ? 92
              : 58,
          }}
          axis={true}
          grid={{ x: false, y: true }}
          tooltipContext={{ mode: "bisect-x" }}
          highlight={{ lines: true, points: true }}
          series={data.series.map((series, index) => ({
            key: `series${index}`,
            label: series.name,
            value: (row: Record<string, unknown>) =>
              row[`series${index}`] as number | null,
            color: colors[index % colors.length],
          }))}
          props={{
            yAxis: {
              format: (value: number) =>
                formatDashboardValue(
                  value,
                  data.unit === "tokens" ? "" : data.unit,
                ),
              tickSpacing: 48,
              tickLabelProps: {
                style:
                  "font-weight: 500; font-family: var(--font-sans); font-variant-numeric: tabular-nums slashed-zero;",
              },
            },
            xAxis: {
              tickSpacing: 90,
              tickLabelProps: {
                style:
                  "font-weight: 500; font-family: var(--font-sans); font-variant-numeric: tabular-nums slashed-zero;",
              },
              format: (date: Date) =>
                timeRange === "last_7_days"
                  ? date.toLocaleDateString([], {
                      month: "short",
                      day: "numeric",
                    })
                  : date.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
            },
          }}
        >
          {#snippet marks({
            context,
          })}{#each context.series.visibleSeries as s, index (s.key)}<Spline
                seriesKey={s.key}
                strokeWidth={2}
                stroke={colors[index % colors.length]}
              />
              <Points
                data={isolatedPoints(s.key)}
                seriesKey={s.key}
                r={2.5}
                fill={colors[index % colors.length]}
              />
            {/each}
            {#if panelMarkers.length > 0}
              <DeploymentMarkersLines
                markers={panelMarkers}
                xScale={(value) => context.xScale(value)}
                width={context.width}
                height={context.height}
              />
            {/if}
          {/snippet}
          {#snippet aboveContext({ context })}
            {#if panelMarkers.length > 0 && appId}
              <DeploymentMarkersPins
                markers={panelMarkers}
                {appId}
                xScale={(value) => context.xScale(value)}
                width={context.width}
                height={context.height}
                padding={context.padding}
              />
            {/if}
          {/snippet}
          {#snippet tooltip()}
            {#snippet valueFormatter({
              value,
              name,
            }: {
              value: unknown;
              name: string;
            })}
              <span class="min-w-0 flex-1 break-words text-muted-foreground"
                >{name}</span
              >
              <span class="shrink-0 font-medium tabular-nums"
                >{formatDashboardValue(
                  typeof value === "number" ? value : null,
                  data.unit,
                  false,
                )}</span
              >
            {/snippet}
            <ChartTooltip
              class="max-w-[min(22rem,calc(100vw-2rem))] border-transparent ring-1 ring-foreground/10"
              labelFormatter={(value) =>
                new Date(value).toLocaleString([], {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              formatter={valueFormatter}
            />
          {/snippet}
        </AreaChart>
      </ChartContainer>
    </div>
    {#if data.series.length > 1 || panel.groupBy !== "none"}<div
        class="panel-scroll flex max-h-16 shrink-0 flex-wrap gap-x-3 gap-y-1 overflow-y-auto px-3 pb-2 text-xs text-muted-foreground"
        aria-label="Chart legend"
      >
        {#each data.series as series, index (series.name)}<span
            class="inline-flex max-w-full items-center gap-1.5"
            ><span
              class="size-1.5 rounded-full"
              style:background={colors[index % colors.length]}
            ></span><span class="truncate" title={series.name}
              >{series.name}</span
            ></span
          >{/each}
      </div>{/if}
  {/if}
  {#if data && panel.visualization === "stat" && panel.source !== "heartbeats"}
    <div
      class="flex min-h-8 shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t bg-muted/20 px-3 py-1.5 text-xs text-muted-foreground"
      class:pr-9={editing}
      data-testid="panel-comparison"
    >
      {#each data.series as series (series.name)}
        {@const comparison = getPanelComparison(
          series.value,
          series.previousValue,
          getPanelTrendDirection(panel, series.name),
        )}
        <span
          class="inline-flex min-w-0 items-center gap-1"
          title={`Previous ${timePresetLabels[timeRange].short}: ${formatValue(series.previousValue)}`}
        >
          {#if data.series.length > 1}<span class="max-w-24 truncate"
              >{series.name}</span
            >{/if}
          <span
            class="inline-flex items-center gap-1 tabular-nums"
            class:text-green-600={comparison.tone === "positive"}
            class:dark:text-green-400={comparison.tone === "positive"}
            class:text-red-600={comparison.tone === "negative"}
            class:dark:text-red-400={comparison.tone === "negative"}
          >
            {#if comparison.change !== null && comparison.change > 0}<IconTrendingUp
                class="size-3.5"
                aria-label="Increased"
              />{:else if comparison.change !== null && comparison.change < 0}<IconTrendingDown
                class="size-3.5"
                aria-label="Decreased"
              />{/if}
            {comparison.label}
          </span>
          {#if comparison.change !== null && comparison.change !== 0}<span
              >{timePresetLabels[timeRange].short}</span
            >{/if}
        </span>
      {/each}
    </div>
  {/if}
  {#if data && failed}
    <div
      role="status"
      class="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-1.5 text-xs text-muted-foreground"
    >
      Refresh failed · showing previous data
      <Button
        variant="link"
        size="sm"
        class="h-auto p-0 text-xs"
        data-panel-action
        onclick={() => retry++}>Retry</Button
      >
    </div>
  {:else if data && loading}
    <span class="pointer-events-none absolute top-1 right-3"
      ><Spinner class="size-3 text-muted-foreground" /><span class="sr-only"
        >Refreshing panel</span
      ></span
    >
  {/if}
</div>

<style>
  .panel-scroll {
    scrollbar-width: thin;
    scrollbar-gutter: stable;
  }
</style>
