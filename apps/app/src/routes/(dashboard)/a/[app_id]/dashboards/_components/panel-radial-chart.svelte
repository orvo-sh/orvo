<script lang="ts">
  import PanelTooltip from "./panel-tooltip.svelte";
  import type { DashboardPanel } from "$lib/dashboards/schema";
  import { formatDashboardValue, formatShare } from "$lib/dashboards/format";
  import {
    ChartContainer,
    ChartTooltip,
    type ChartConfig,
  } from "@repo/components/ui/chart";
  import * as Tooltip from "@repo/components/ui/tooltip";
  import { PieChart } from "layerchart";

  // panel-content passes chartConfig to every chart; this chart builds its own config.
  // eslint-disable-next-line svelte/no-unused-props
  let {
    panel,
    series: inputSeries,
    colors: inputColors,
    formatValue,
    unit = "",
    total = null,
    seriesCount = 0,
  }: {
    panel: DashboardPanel;
    series: { name: string; value: number | null }[];
    colors: string[];
    chartConfig?: ChartConfig;
    formatValue: (value: number | null) => string;
    unit?: string;
    total?: number | null;
    seriesCount?: number;
  } = $props();
  const dataSeries = $derived(
    panel.visualization === "donut" &&
      total !== null &&
      seriesCount > inputSeries.length &&
      total > inputSeries.reduce((sum, series) => sum + (series.value ?? 0), 0)
      ? [
          ...inputSeries,
          {
            name: "Other",
            value:
              total -
              inputSeries.reduce((sum, series) => sum + (series.value ?? 0), 0),
          },
        ]
      : inputSeries,
  );
  const colors = $derived(
    dataSeries.length > inputSeries.length
      ? [...inputColors, "var(--color-muted-foreground)"]
      : inputColors,
  );
  const donutData = $derived(
    dataSeries.map((series, index) => ({
      key: `series${index}`,
      name: series.name,
      value: series.value ?? 0,
    })),
  );
  const donutConfig = $derived<ChartConfig>(
    Object.fromEntries(
      donutData.map((series, index) => [
        series.key,
        { label: series.name, color: colors[index] },
      ]),
    ),
  );
  const donutTotal = $derived(
    donutData.reduce((total, series) => total + series.value, 0),
  );
</script>

{#if panel.visualization === "donut"}
  {#if donutData.some((series) => series.value < 0)}
    <p
      class="flex flex-1 items-center justify-center px-3 text-center text-sm text-muted-foreground"
    >
      Donut charts require non-negative values.
    </p>
  {:else}
    <div
      data-testid="dashboard-donut"
      class="@container min-h-0 flex-1 [scrollbar-width:thin] overflow-auto px-3 pb-3"
      tabindex="0"
      role="region"
      aria-label={`${panel.title} breakdown`}
    >
      <div
        class="flex min-h-full flex-col items-center justify-center gap-3 @min-[22rem]:flex-row"
      >
        <div class="relative aspect-square w-28 shrink-0 @min-[22rem]:w-32">
          {#if donutTotal > 0}
            <ChartContainer
              config={donutConfig}
              class="aspect-square size-full"
            >
              <PieChart
                data={donutData}
                key="key"
                label="name"
                value="value"
                cRange={colors}
                innerRadius={0.72}
                padAngle={0}
                tooltipContext={{ mode: "manual" }}
              >
                {#snippet tooltip()}
                  {#snippet valueFormatter({
                    value,
                    name,
                  }: {
                    value: unknown;
                    name: string;
                  })}
                    <span class="block w-full break-words text-muted-foreground"
                      >{donutConfig[name]?.label ?? name}</span
                    ><span class="font-medium tabular-nums"
                      >{formatDashboardValue(
                        typeof value === "number" ? value : null,
                        unit,
                        false,
                      )}</span
                    >
                  {/snippet}
                  <ChartTooltip
                    hideLabel
                    class="max-w-40 min-w-0 border-transparent text-foreground ring-1 ring-foreground/10"
                    formatter={valueFormatter}
                  />
                {/snippet}
              </PieChart>
            </ChartContainer>
          {:else}
            <svg viewBox="0 0 200 200" class="size-full" aria-hidden="true"
              ><circle
                cx="100"
                cy="100"
                r="80"
                fill="none"
                stroke="var(--color-muted)"
                stroke-width="28"
              /></svg
            >
          {/if}
          <div
            class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center"
          >
            <p
              class="max-w-full text-base leading-tight font-semibold break-words text-foreground tabular-nums"
              data-testid="donut-total"
            >
              {formatValue(donutTotal)}
            </p>
            <p class="mt-1 text-xs text-muted-foreground">Total</p>
          </div>
        </div>
        <ul
          class="w-full min-w-0 flex-1 space-y-1 text-sm"
          aria-label="Series breakdown"
        >
          {#each dataSeries as series, index (series.name)}
            <li>
              <Tooltip.Root>
                <Tooltip.Trigger
                  class="flex w-full min-w-0 items-center gap-2 py-1 text-left"
                >
                  <span
                    class="size-1.5 shrink-0 rounded-full"
                    style:background={colors[index % colors.length]}
                  ></span>
                  <span class="min-w-0 flex-1 truncate text-muted-foreground"
                    >{series.name}</span
                  >
                  <span
                    class="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 font-medium tabular-nums"
                    >{formatValue(series.value)}</span
                  >
                  <span
                    class="w-11 shrink-0 text-right text-xs text-muted-foreground tabular-nums"
                    >{series.value === null
                      ? "—"
                      : formatShare(series.value, donutTotal)}</span
                  >
                </Tooltip.Trigger>
                <PanelTooltip
                  >{series.name}: {formatDashboardValue(
                    series.value,
                    unit,
                    false,
                  )}</PanelTooltip
                >
              </Tooltip.Root>
            </li>
          {/each}
        </ul>
      </div>
    </div>
  {/if}
{:else if panel.visualization === "gauge"}
  <div
    data-testid="dashboard-gauges"
    class="min-h-0 flex-1 [scrollbar-width:thin] overflow-auto px-3 pb-3"
    tabindex="0"
    role="region"
    aria-label={`${panel.title} gauges`}
  >
    <div
      class="grid min-h-full grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] items-center justify-items-center gap-5"
    >
      {#each dataSeries as series (series.name)}
        {@const progress =
          series.value === null
            ? 0
            : Math.max(
                0,
                Math.min(
                  1,
                  (series.value - (panel.gaugeMin ?? 0)) /
                    ((panel.gaugeMax ?? 100) - (panel.gaugeMin ?? 0)),
                ),
              )}
        <Tooltip.Root>
          <Tooltip.Trigger
            class="w-full max-w-40 min-w-0 text-center"
            aria-label={`${series.name}: ${formatDashboardValue(series.value, unit, false)}`}
          >
            <span class="relative block">
              <svg viewBox="0 0 220 125" class="w-full" aria-hidden="true">
                <path
                  d="M 20 110 A 90 90 0 0 1 200 110"
                  fill="none"
                  stroke="var(--color-muted)"
                  stroke-width="16"
                  stroke-linecap="round"
                />
                {#if progress > 0}<path
                    d="M 20 110 A 90 90 0 0 1 200 110"
                    fill="none"
                    stroke={progress >= 0.9
                      ? "var(--color-destructive)"
                      : progress >= 0.7
                        ? "var(--color-amber-500)"
                        : "var(--color-primary)"}
                    stroke-width="16"
                    stroke-linecap="round"
                    pathLength="100"
                    stroke-dasharray={`${progress * 100} 100`}
                  />{/if}
              </svg>
              <span
                class="absolute inset-x-6 bottom-2 block text-base leading-tight font-semibold break-words text-foreground tabular-nums"
                >{formatValue(series.value)}</span
              >
            </span>
            <span
              class="mt-1 flex justify-between gap-2 text-xs text-muted-foreground tabular-nums"
              ><span>{formatValue(panel.gaugeMin ?? 0)}</span><span
                >{formatValue(panel.gaugeMax ?? 100)}</span
              ></span
            >
            {#if dataSeries.length > 1 || series.name !== "All"}<span
                class="mt-2 block truncate text-sm text-muted-foreground"
                >{series.name}</span
              >{/if}
          </Tooltip.Trigger>
          <PanelTooltip
            >{series.name}: {formatDashboardValue(series.value, unit, false)} · Range
            {formatValue(panel.gaugeMin ?? 0)}–{formatValue(
              panel.gaugeMax ?? 100,
            )}</PanelTooltip
          >
        </Tooltip.Root>
      {/each}
    </div>
  </div>
{/if}
