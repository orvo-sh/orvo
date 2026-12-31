<script lang="ts">
  import { replaceState } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { getDeploymentComparisonQuery } from "$lib/api/deployments.remote";
  import { useChatState } from "$lib/chat";
  import { getPanelComparison } from "$lib/dashboards/format";
  import * as Select from "@repo/components/ui/select";
  import { Button } from "@repo/components/ui/button";
  import { toast } from "@repo/components/ui/sonner";
  import { formatDuration } from "@repo/utils";
  import {
    IconArrowUpRight,
    IconCopy,
    IconExternalLink,
    IconTrendingDown,
    IconTrendingUp,
  } from "@tabler/icons-svelte";
  import { untrack } from "svelte";
  import PageContainer from "../../_components/page-container/page-container.svelte";
  import ChartCard from "../../overview/_components/chart-card.svelte";
  import DeploymentAuthor from "../_components/deployment-author.svelte";
  import DeploymentStatusBadge from "../_components/deployment-status-badge.svelte";

  let { data } = $props();

  const chat = useChatState();
  const windowOptions = ["15m", "30m", "1h", "6h", "24h"] as const;

  let activeWindow = $state<(typeof windowOptions)[number]>(
    untrack(() => data.window),
  );
  let comparison = $state(untrack(() => data.comparison));
  let comparisonLoading = $state(false);
  let comparisonError = $state<string | null>(
    untrack(() => data.comparisonError),
  );

  $effect(() => {
    activeWindow = data.window;
    comparison = data.comparison;
    comparisonError = data.comparisonError;
  });

  const deployment = $derived(data.deployment);

  const deploymentChatContext = $derived({
    kind: "deployment",
    resourceId: deployment.id,
    label: `${deployment.service} ${deployment.version}`,
    metadata: {
      service: deployment.service,
      environment: deployment.environment,
      version: deployment.version,
      status: deployment.status,
      commitSha: deployment.commitSha ?? null,
      deployedAt: new Date(deployment.deployedAt).toISOString(),
    },
  } satisfies import("$lib/chat").ChatContextDescriptor);

  $effect(() => {
    if (chat.railOpen) {
      chat.context = $state.snapshot(deploymentChatContext);
    }
  });

  const selectWindow = async (nextWindow: (typeof windowOptions)[number]) => {
    if (comparisonLoading || (activeWindow === nextWindow && !comparisonError))
      return;
    comparisonLoading = true;
    comparisonError = null;

    try {
      const res = await getDeploymentComparisonQuery({
        id: deployment.id,
        window: nextWindow,
      }).run();
      if (res.success) {
        comparison = res.data;
        activeWindow = nextWindow;
        const url = new URL(page.url);
        url.searchParams.set("window", nextWindow);
        // eslint-disable-next-line svelte/no-navigation-without-resolve
        replaceState(url, page.state);
      } else {
        comparisonError = res.error;
        toast.error(res.error);
      }
    } catch {
      comparisonError = "Could not load deployment comparison.";
      toast.error(comparisonError);
    } finally {
      comparisonLoading = false;
    }
  };

  const copySha = async () => {
    if (!deployment.commitSha) return;
    try {
      await navigator.clipboard.writeText(deployment.commitSha);
      toast.success("Commit SHA copied.");
    } catch {
      toast.error("Could not copy commit SHA.");
    }
  };

  const formatAbsoluteTime = (value: Date | string) =>
    new Date(value).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

  const formatRelativeTime = (value: Date | string) => {
    const diffSeconds = Math.max(
      0,
      Math.floor((Date.now() - new Date(value).getTime()) / 1000),
    );
    if (diffSeconds < 60) return `${diffSeconds}s ago`;
    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${Math.floor(diffHours / 24)}d ago`;
  };

  const telemetryHref = (signal: "traces" | "logs", errorsOnly = false) => {
    const deployedAt = new Date(deployment.deployedAt);
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local query builder, not reactive state
    const query = new URLSearchParams({
      start: comparison?.afterStartAtUtc ?? deployedAt.toISOString(),
      end:
        comparison?.explore.endAtUtc ??
        new Date(deployedAt.getTime() + 60 * 60_000).toISOString(),
    });
    const addFilter = (attribute: string, value: string) =>
      query.append(
        "filter",
        JSON.stringify({ attribute, operator: "eq", value }),
      );

    addFilter(
      signal === "traces" ? "service.name" : "service",
      deployment.service,
    );
    addFilter(
      signal === "traces" ? "deployment.environment" : "environment",
      deployment.environment,
    );
    const version =
      signal === "traces"
        ? comparison?.explore.traceVersionFilter
        : comparison?.explore.logVersionFilter;
    if (version) addFilter(version.attribute, version.value);
    if (errorsOnly) addFilter("trace.status", "error");

    const route =
      signal === "traces"
        ? resolve("/(dashboard)/a/[app_id]/traces", {
            app_id: deployment.appId,
          })
        : resolve("/(dashboard)/a/[app_id]/logs", { app_id: deployment.appId });
    return `${route}?${query}`;
  };

  const tracesHref = $derived(telemetryHref("traces"));
  const errorTracesHref = $derived(telemetryHref("traces", true));
  const logsHref = $derived(telemetryHref("logs"));

  const errorDelta = $derived(
    comparison
      ? getPanelComparison(
          comparison.errorRate.after,
          comparison.errorRate.before,
          "lower",
        )
      : null,
  );
  const latencyDelta = $derived(
    comparison
      ? getPanelComparison(
          comparison.latencyMs.p95After,
          comparison.latencyMs.p95Before,
          "lower",
        )
      : null,
  );
  const throughputDelta = $derived(
    comparison
      ? getPanelComparison(
          comparison.throughputPerMin.after,
          comparison.throughputPerMin.before,
          "neutral",
        )
      : null,
  );

  const errorChartData = $derived(
    comparison?.errorRate.series.map((b) => ({
      timestamp: new Date(b.startAtUtc),
      value: b.value,
    })) ?? [],
  );
  const latencyChartData = $derived(
    comparison?.latencyMs.series.map((b) => ({
      timestamp: new Date(b.startAtUtc),
      value: b.value,
    })) ?? [],
  );
  const throughputChartData = $derived(
    comparison?.throughputPerMin.series.map((b) => ({
      timestamp: new Date(b.startAtUtc),
      value: b.value,
    })) ?? [],
  );

  const formatRate = (value: number | null) =>
    value === null ? "—" : `${value.toFixed(2)}%`;
  const formatLatency = (value: number | null) =>
    value === null
      ? "—"
      : value > 0 && value < 1
        ? `${(value * 1000).toPrecision(3)} µs`
        : `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)} ms`;
  const formatThroughput = (value: number | null) =>
    value === null ? "—" : `${value.toFixed(1)}/min`;

  const chartTime = (value: Date) =>
    value.toLocaleString(undefined, {
      ...(comparison && comparison.requestedWindowSeconds >= 86400
        ? { month: "short" as const, day: "numeric" as const }
        : {}),
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

  const metrics = $derived(
    comparison
      ? [
          {
            title: "Error rate",
            before: comparison.errorRate.before,
            after: comparison.errorRate.after,
            format: formatRate,
            delta: errorDelta,
            series: errorChartData,
            color: "var(--color-destructive)",
          },
          {
            title: "p95 latency",
            before: comparison.latencyMs.p95Before,
            after: comparison.latencyMs.p95After,
            format: formatLatency,
            delta: latencyDelta,
            series: latencyChartData,
            color: "var(--color-primary)",
          },
          {
            title: "Throughput",
            before: comparison.throughputPerMin.before,
            after: comparison.throughputPerMin.after,
            format: formatThroughput,
            delta: throughputDelta,
            series: throughputChartData,
            color: "var(--color-chart-2)",
          },
        ]
      : [],
  );
</script>

<PageContainer
  title={deployment.version}
  back={{
    href: `/a/${page.params.app_id}/deployments`,
    title: "Deployments",
  }}
  contentClass="px-4 py-6 sm:px-6 sm:py-7"
  scout={deploymentChatContext}
>
  {#snippet actions()}
    <Select.Root
      type="single"
      value={activeWindow}
      onValueChange={(value) => {
        if (value) void selectWindow(value as typeof activeWindow);
      }}
    >
      <Select.Trigger
        aria-label="Comparison window"
        disabled={comparisonLoading}
        class="sm:hidden">{activeWindow}</Select.Trigger
      >
      <Select.Content>
        {#each windowOptions as option (option)}<Select.Item
            value={option}
            label={option}
          />{/each}
      </Select.Content>
    </Select.Root>
    <div
      class="hidden shrink-0 gap-1 rounded-lg border bg-secondary p-0.75 sm:flex"
      role="group"
      aria-label="Comparison window"
    >
      {#each windowOptions as option (option)}
        <Button
          class="h-6"
          variant={activeWindow === option ? "default" : "ghost"}
          size="sm"
          disabled={comparisonLoading}
          aria-pressed={activeWindow === option}
          onclick={() => void selectWindow(option)}>{option}</Button
        >
      {/each}
    </div>
  {/snippet}

  <div class="flex w-full max-w-5xl flex-col gap-6">
    <section class="flex items-start gap-3" aria-label="Deployment summary">
      {#if deployment.author || deployment.authorAvatarUrl}
        <DeploymentAuthor
          author={deployment.author}
          avatarUrl={deployment.authorAvatarUrl}
          size="lg"
          avatarOnly
        />
      {/if}
      <div class="min-w-0 flex-1 space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="min-w-0 text-sm font-medium break-words">
            {deployment.version}
          </h2>
          <DeploymentStatusBadge status={deployment.status} />
        </div>
        <p class="text-[0.8rem] text-muted-foreground">
          {#if deployment.author?.trim()}
            <span class="font-medium text-secondary-foreground"
              >{deployment.author}</span
            > deployed
          {:else}
            Deployed
          {/if}
          <span class="font-medium text-secondary-foreground"
            >{deployment.service}</span
          >
          to
          <span class="font-medium text-secondary-foreground"
            >{deployment.environment}</span
          >
          <time
            datetime={new Date(deployment.deployedAt).toISOString()}
            title={formatAbsoluteTime(deployment.deployedAt)}
            class="font-medium text-secondary-foreground"
            >{formatRelativeTime(deployment.deployedAt)}</time
          >.
        </p>
        {#if deployment.commitSha}
          <div
            class="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
          >
            <span>Commit</span>
            {#if deployment.commitUrl}
              <Button
                href={deployment.commitUrl}
                target="_blank"
                rel="noreferrer"
                variant="link"
                class="h-auto gap-1 p-0 text-xs font-normal"
              >
                <code>{deployment.commitSha.slice(0, 12)}</code
                ><IconExternalLink class="size-3" />
              </Button>
            {:else}
              <code class="truncate" title={deployment.commitSha}
                >{deployment.commitSha.slice(0, 12)}</code
              >
            {/if}
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Copy commit SHA"
              onclick={() => void copySha()}
            >
              <IconCopy data-slot="button-icon" />
            </Button>
          </div>
        {/if}
      </div>
    </section>

    <section
      class="space-y-4"
      aria-label="Performance comparison"
      aria-busy={comparisonLoading}
    >
      <div class="space-y-1">
        <h2 class="text-sm font-medium">Performance comparison</h2>
        <p class="text-[0.8rem] text-muted-foreground">
          {#if comparison}
            {formatDuration(
              Math.floor(comparison.effectiveWindowSeconds / 60) * 60,
            )} before and after deployment.
            {#if comparison.isPartialWindow}The {activeWindow} window is still collecting.{/if}
          {:else}Compare server traces before and after this deployment.{/if}
        </p>
      </div>
      {#if comparisonError}
        <div
          class="flex flex-wrap items-center justify-between gap-2 text-sm text-destructive"
          role="status"
        >
          <span>{comparisonError}</span>
          <Button
            variant="outline"
            disabled={comparisonLoading}
            onclick={() => {
              void selectWindow(activeWindow);
            }}>Retry</Button
          >
        </div>
      {/if}
      {#if comparison && !comparison.matchedEnvironment}
        <p
          class="rounded-lg bg-amber-600/7 px-3 py-2 text-[0.8rem] text-amber-800 dark:text-amber-300"
          role="status"
        >
          No traces matched {deployment.environment}. This comparison includes
          all environments for {deployment.service}.
        </p>
      {/if}
      {#if comparison && (comparison.beforePoints === 0 || comparison.afterPoints === 0)}
        <p class="text-sm text-muted-foreground" role="status">
          {#if comparison.beforePoints === 0 && comparison.afterPoints === 0}
            No server traces found in this window.
          {:else if comparison.beforePoints === 0}No server traces found before
            this deployment.
          {:else}No server traces found after this deployment yet.{/if}
        </p>
      {/if}
      {#if comparison}
        <div class="grid gap-3 xl:grid-cols-3">
          {#each metrics as metric (metric.title)}
            <ChartCard
              title={metric.title}
              data={metric.series}
              color={metric.color}
              valueFormatter={metric.format}
              summaryValue={metric.after}
              summaryLabel="After"
              yDomain={[0, null]}
              yFormat={metric.format}
              xFormat={chartTime}
              markers={comparison.markers}
              appId={page.params.app_id ?? ""}
              highlightDeploymentId={deployment.id}
              loading={comparisonLoading}
            >
              {#snippet details()}
                <div
                  class="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
                >
                  <span class="text-muted-foreground"
                    >Before {metric.format(metric.before)}</span
                  >
                  {#if metric.delta?.change != null}
                    <span
                      class={`inline-flex items-center gap-1 ${metric.delta.tone === "positive" ? "text-green-600" : metric.delta.tone === "negative" ? "text-destructive" : "text-muted-foreground"}`}
                    >
                      {#if metric.delta.change > 0}<IconTrendingUp
                          class="size-3"
                        />{:else if metric.delta.change < 0}<IconTrendingDown
                          class="size-3"
                        />{/if}
                      {metric.delta.change > 0
                        ? "+"
                        : ""}{metric.delta.change.toFixed(1)}% vs before
                    </span>
                  {/if}
                </div>
              {/snippet}
            </ChartCard>
          {/each}
        </div>
        <p class="text-xs text-muted-foreground">
          {comparison.beforePoints.toLocaleString()} traces before · {comparison.afterPoints.toLocaleString()}
          after. Hover the charts for exact times and values.
        </p>
      {/if}
    </section>

    <div
      class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
    >
      <section class="space-y-3" aria-label="Explore telemetry">
        <h2 class="text-sm font-medium">Explore after deployment</h2>
        <p class="text-[0.8rem] text-muted-foreground">
          {#if comparison?.explore.logVersionFilter && comparison.explore.traceVersionFilter}
            Logs and traces are filtered to {deployment.version}.
          {:else if comparison?.explore.traceVersionFilter}
            Traces are filtered to {deployment.version}. Logs use the service,
            environment, and time window.
          {:else if comparison?.explore.logVersionFilter}
            Logs are filtered to {deployment.version}. Traces use the service,
            environment, and time window.
          {:else if comparison}
            No matching version tag. Links use the service, environment, and
            time window.
          {:else}
            Open {deployment.service} in {deployment.environment} after this deployment.
          {/if}
        </p>
        <div class="flex flex-wrap gap-2">
          <Button href={tracesHref} variant="outline">
            Traces
            <IconArrowUpRight data-slot="button-icon" />
          </Button>
          <Button href={errorTracesHref} variant="outline">
            Error traces
            <IconArrowUpRight data-slot="button-icon" />
          </Button>
          <Button href={logsHref} variant="outline">
            Logs
            <IconArrowUpRight data-slot="button-icon" />
          </Button>
        </div>
      </section>

      <section class="space-y-3" aria-label="Related incidents">
        <div class="flex items-baseline justify-between gap-2">
          <h2 class="text-sm font-medium">Related incidents</h2>
          <span class="text-xs text-muted-foreground">
            30m before to 2h after
          </span>
        </div>

        {#if data.relatedIncidents.length === 0}
          <p class="py-2 text-sm text-muted-foreground">
            No incidents opened around this deployment.
          </p>
        {:else}
          <div class="divide-y">
            {#each data.relatedIncidents as inc (inc.id)}
              <a
                href={resolve(`/a/${page.params.app_id}/incidents/${inc.id}`)}
                class="flex items-start justify-between gap-3 py-2.5 text-sm transition-colors hover:text-primary"
              >
                <div class="min-w-0 space-y-0.5">
                  <div class="flex items-center gap-2">
                    <span
                      class={`size-1.5 shrink-0 rounded-full ${inc.status === "open" ? "bg-destructive" : inc.status === "resolved" ? "bg-emerald-500" : "bg-muted-foreground/40"}`}
                    ></span>
                    <span class="truncate font-medium">{inc.title}</span>
                  </div>
                  <p class="text-xs text-muted-foreground capitalize">
                    {inc.status} · {inc.severity}{inc.serviceName
                      ? ` · ${inc.serviceName}`
                      : ""}
                  </p>
                </div>
                <span
                  class="shrink-0 text-xs text-muted-foreground tabular-nums"
                >
                  {formatRelativeTime(inc.openedAt)}
                </span>
              </a>
            {/each}
          </div>
        {/if}
      </section>
    </div>
  </div>
</PageContainer>
