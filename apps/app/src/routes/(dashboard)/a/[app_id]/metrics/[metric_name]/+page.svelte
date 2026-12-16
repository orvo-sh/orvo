<script lang="ts">
  import { useDeploymentMarkers } from "$lib/preferences/deployment-markers";
  import { goto } from "$app/navigation";
  import { navigating, page } from "$app/state";
  import { Button } from "@repo/components/ui/button";
  import * as Select from "@repo/components/ui/select";
  import { formatNumber } from "@repo/utils";
  import { IconRocket } from "@tabler/icons-svelte";
  import MetricsTimeseriesChart from "../_components/metrics-timeseries-chart.svelte";
  import MetricsSummaryCard from "../_components/metrics-summary-card.svelte";
  import { formatMetricValue } from "../format";
  import { createMetricsStateSearchParams } from "../state";

  let { data } = $props();

  const loading = $derived(
    navigating.to?.url.pathname.startsWith(
      `/a/${page.params.app_id}/metrics`,
    ) ?? false,
  );
  const result = $derived(data.metricsResult);
  const selectedMetric = $derived(data.selectedMetric);
  const showDeploys = useDeploymentMarkers();
  const visibleMarkers = $derived(
    $showDeploys ? (data.deploymentMarkers ?? []) : [],
  );

  const formatDateTime = (value: string | null) => {
    if (!value) {
      return "No data";
    }

    return new Date(value).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  };

  const updateAggregation = async (nextAggregation: string) => {
    if (!nextAggregation || nextAggregation === data.aggregation) {
      return;
    }

    const searchParams = createMetricsStateSearchParams({
      time: data.time,
      search: data.search,
      live: data.live,
      aggregation: nextAggregation as typeof data.aggregation,
    });
    const target = searchParams.toString()
      ? `${page.url.pathname}?${searchParams.toString()}`
      : page.url.pathname;
    // Same-route query update; the pathname comes from the current URL.
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    await goto(target, {
      keepFocus: true,
      noScroll: true,
      replaceState: true,
    });
  };
</script>

<div class="flex h-full min-h-0 flex-col bg-background">
  <div class="border-b bg-background px-4 py-3">
    <div class="flex items-center justify-between gap-4">
      <div class="min-w-0">
        <p class="truncate text-sm font-medium">
          {selectedMetric?.name ?? data.metricName}
        </p>
      </div>

      <div class="flex items-center gap-2">
        {#if (data.deploymentMarkers?.length ?? 0) > 0}
          <Button
            variant={$showDeploys ? "secondary" : "outline"}
            size="sm"
            aria-pressed={$showDeploys}
            onclick={() => {
              $showDeploys = !$showDeploys;
            }}
          >
            <IconRocket data-slot="button-icon" />
            Deploys ({data.deploymentMarkers.length})
          </Button>
        {/if}
        <div class="w-40">
          {#if data.aggregationOptions.length > 1}
            <Select.Root
              type="single"
              value={data.aggregation}
              onValueChange={(value) => {
                if (!value) {
                  return;
                }

                void updateAggregation(value);
              }}
            >
              <Select.Trigger class="bg-background">
                {data.aggregationOptions.find(
                  (option) => option.value === data.aggregation,
                )?.label ?? data.aggregation}
              </Select.Trigger>
              <Select.Content>
                {#each data.aggregationOptions as option (option.value)}
                  <Select.Item value={option.value} label={option.label} />
                {/each}
              </Select.Content>
            </Select.Root>
          {/if}
        </div>
      </div>
    </div>
  </div>

  <div class="min-h-0 flex-1 overflow-auto bg-background p-3">
    {#if !result.success}
      <div
        class="border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"
      >
        {result.error}
      </div>
    {:else if !selectedMetric}
      <div class="border px-4 py-10 text-center text-sm text-muted-foreground">
        This metric could not be found for the selected time range.
      </div>
    {:else}
      <div class="grid gap-3">
        <div class="grid gap-3 md:grid-cols-2">
          <MetricsSummaryCard
            title="Value in range"
            value={formatMetricValue(
              selectedMetric.lastValue,
              selectedMetric.unit,
              data.aggregation,
              data.metricName,
            )}
            meta={formatDateTime(selectedMetric.lastSeen)}
            {loading}
          />
          <MetricsSummaryCard
            title="Points in range"
            value={formatNumber(result.data.summary.totalPoints)}
            meta={data.aggregationOptions.find(
              (option) => option.value === data.aggregation,
            )?.label}
            {loading}
          />
          <MetricsSummaryCard
            title="Services"
            value={formatNumber(selectedMetric.services)}
            meta={`${formatNumber(selectedMetric.containers)} containers`}
            {loading}
          />
          <MetricsSummaryCard
            title="Last point"
            value={formatDateTime(result.data.summary.lastSeen)}
            meta={`${formatNumber(result.data.summary.environmentCount)} environments`}
            {loading}
          />
        </div>

        <MetricsTimeseriesChart
          metricName={data.metricName}
          title={selectedMetric.name}
          series={result.data.series}
          aggregation={data.aggregation}
          unit={selectedMetric.unit}
          markers={visibleMarkers}
          appId={page.params.app_id ?? ""}
          {loading}
        />
      </div>
    {/if}
  </div>
</div>
