<script lang="ts">
  import { replaceState } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { getDeploymentComparisonQuery } from "$lib/api/deployments.remote";
  import { useChatState } from "$lib/chat";
  import { getPanelComparison } from "$lib/dashboards/format";
  import { Button } from "@repo/components/ui/button";
  import { toast } from "@repo/components/ui/sonner";
  import { formatDuration } from "@repo/utils";
  import {
    IconArrowUpRight,
    IconCopy,
    IconExternalLink,
    IconGitCommit,
    IconSparkle,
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
    if (comparisonLoading || activeWindow === nextWindow) return;
    activeWindow = nextWindow;
    comparisonLoading = true;
    comparisonError = null;

    const url = new URL(page.url);
    url.searchParams.set("window", nextWindow);
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    replaceState(url, page.state);

    try {
      const res = await getDeploymentComparisonQuery({
        id: deployment.id,
        window: nextWindow,
      }).run();
      if (res.success) {
        comparison = res.data;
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

  const telemetryWindow = $derived.by(() => {
    const deployedMs = new Date(deployment.deployedAt).getTime();
    return {
      start: new Date(deployedMs - 15 * 60_000).toISOString(),
      end: new Date(deployedMs + 60 * 60_000).toISOString(),
    };
  });

  const tracesHref = $derived(
    `/a/${page.params.app_id}/traces?start=${encodeURIComponent(telemetryWindow.start)}&end=${encodeURIComponent(telemetryWindow.end)}&filter=${encodeURIComponent(JSON.stringify({ attribute: "service.name", operator: "eq", value: deployment.service }))}`,
  );
  const errorTracesHref = $derived(
    `${tracesHref}&filter=${encodeURIComponent(JSON.stringify({ attribute: "trace.status", operator: "eq", value: "error" }))}`,
  );
  const logsHref = $derived(
    `/a/${page.params.app_id}/logs?start=${encodeURIComponent(telemetryWindow.start)}&end=${encodeURIComponent(telemetryWindow.end)}&filter=${encodeURIComponent(JSON.stringify({ attribute: "service", operator: "eq", value: deployment.service }))}`,
  );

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
    value === null ? "—" : `${Math.round(value)} ms`;
  const formatThroughput = (value: number | null) =>
    value === null ? "—" : `${value.toFixed(1)}/min`;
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
    {#if deployment.commitSha}
      <Button variant="outline" size="sm" onclick={() => void copySha()}>
        <IconCopy data-slot="button-icon" />
        Copy SHA
      </Button>
    {/if}
    {#if deployment.commitUrl}
      <Button
        href={deployment.commitUrl}
        target="_blank"
        rel="noreferrer"
        variant="outline"
        size="sm"
      >
        View commit
        <IconExternalLink data-slot="button-icon" />
      </Button>
    {/if}
  {/snippet}

  <div class="flex w-full max-w-5xl flex-col gap-8">
    <section class="space-y-3" aria-label="Deployment summary">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <DeploymentStatusBadge status={deployment.status} />
        <span class="font-medium text-foreground">{deployment.service}</span>
        <span
          class="rounded-md border px-1.5 py-0.5 text-xs text-muted-foreground"
        >
          {deployment.environment}
        </span>
        <span
          class="text-muted-foreground tabular-nums"
          title={formatAbsoluteTime(deployment.deployedAt)}
        >
          Deployed {formatAbsoluteTime(deployment.deployedAt)} ({formatRelativeTime(
            deployment.deployedAt,
          )})
        </span>
      </div>

      {#if deployment.commitMessage}
        <p class="max-w-3xl text-sm leading-relaxed text-foreground">
          {deployment.commitMessage}
        </p>
      {/if}

      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        {#if deployment.author || deployment.authorAvatarUrl}
          <DeploymentAuthor
            author={deployment.author}
            avatarUrl={deployment.authorAvatarUrl}
            size="sm"
          />
        {/if}
        {#if deployment.commitSha}
          <span class="inline-flex items-center gap-1 font-mono">
            <IconGitCommit class="size-3.5" />
            {deployment.commitSha.slice(0, 12)}
          </span>
        {/if}
      </div>
    </section>

    <section class="space-y-4 border-t pt-6" aria-label="Performance comparison">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-0.5">
          <h2 class="text-sm font-medium">Performance comparison</h2>
          {#if comparison}
            <p class="text-xs text-muted-foreground">
              {#if comparison.beforePoints === 0 && comparison.afterPoints === 0}
                No server trace telemetry recorded for {deployment.service} in this window.
              {:else}
                Comparing {formatDuration(comparison.effectiveWindowSeconds)} before vs after deployment
                {#if comparison.isPartialWindow}
                  ({activeWindow} window still collecting)
                {/if}
                {#if !comparison.matchedEnvironment}
                  · Showing all environments for {deployment.service}
                {/if}
              {/if}
            </p>
          {:else if comparisonError}
            <p class="text-xs text-destructive">{comparisonError}</p>
          {/if}
        </div>

        <div
          class="flex gap-1 rounded-lg border bg-secondary p-0.75"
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
              onclick={() => void selectWindow(option)}
            >
              {option}
            </Button>
          {/each}
        </div>
      </div>

      {#if comparison}
        <div class="grid gap-3 sm:grid-cols-3">
          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs text-muted-foreground">Error rate</p>
            <div class="mt-1.5 flex items-baseline justify-between gap-2">
              <span class="text-xl font-semibold tabular-nums">
                {formatRate(comparison.errorRate.after)}
              </span>
              {#if errorDelta && errorDelta.change !== null}
                <span
                  class={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${errorDelta.tone === "positive" ? "text-emerald-600" : errorDelta.tone === "negative" ? "text-destructive" : "text-muted-foreground"}`}
                >
                  {#if errorDelta.change > 0}
                    <IconTrendingUp class="size-3.5" />
                  {:else if errorDelta.change < 0}
                    <IconTrendingDown class="size-3.5" />
                  {/if}
                  {errorDelta.change > 0 ? "+" : ""}{errorDelta.change.toFixed(1)}%
                </span>
              {/if}
            </div>
            <p class="mt-1 text-xs text-muted-foreground tabular-nums">
              Before: {formatRate(comparison.errorRate.before)}
            </p>
          </div>

          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs text-muted-foreground">p95 latency</p>
            <div class="mt-1.5 flex items-baseline justify-between gap-2">
              <span class="text-xl font-semibold tabular-nums">
                {formatLatency(comparison.latencyMs.p95After)}
              </span>
              {#if latencyDelta && latencyDelta.change !== null}
                <span
                  class={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${latencyDelta.tone === "positive" ? "text-emerald-600" : latencyDelta.tone === "negative" ? "text-destructive" : "text-muted-foreground"}`}
                >
                  {#if latencyDelta.change > 0}
                    <IconTrendingUp class="size-3.5" />
                  {:else if latencyDelta.change < 0}
                    <IconTrendingDown class="size-3.5" />
                  {/if}
                  {latencyDelta.change > 0 ? "+" : ""}{latencyDelta.change.toFixed(1)}%
                </span>
              {/if}
            </div>
            <p class="mt-1 text-xs text-muted-foreground tabular-nums">
              Before: {formatLatency(comparison.latencyMs.p95Before)} · p50: {formatLatency(
                comparison.latencyMs.p50Before,
              )} → {formatLatency(comparison.latencyMs.p50After)}
            </p>
          </div>

          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs text-muted-foreground">Throughput</p>
            <div class="mt-1.5 flex items-baseline justify-between gap-2">
              <span class="text-xl font-semibold tabular-nums">
                {formatThroughput(comparison.throughputPerMin.after)}
              </span>
              {#if throughputDelta && throughputDelta.change !== null}
                <span
                  class="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground tabular-nums"
                >
                  {#if throughputDelta.change > 0}
                    <IconTrendingUp class="size-3.5" />
                  {:else if throughputDelta.change < 0}
                    <IconTrendingDown class="size-3.5" />
                  {/if}
                  {throughputDelta.change > 0 ? "+" : ""}{throughputDelta.change.toFixed(
                    1,
                  )}%
                </span>
              {/if}
            </div>
            <p class="mt-1 text-xs text-muted-foreground tabular-nums">
              Before: {formatThroughput(comparison.throughputPerMin.before)}
            </p>
          </div>
        </div>

        <div class="grid gap-3 lg:grid-cols-3">
          <ChartCard
            title="Error rate"
            data={errorChartData}
            color="var(--color-destructive)"
            valueFormatter={(v) => `${v.toFixed(2)}%`}
            summaryValue={comparison.errorRate.after}
            yDomain={[0, null]}
            yFormat={(v) => `${v.toFixed(1)}%`}
            markers={comparison.markers}
            appId={page.params.app_id ?? ""}
            highlightDeploymentId={deployment.id}
            loading={comparisonLoading}
          />
          <ChartCard
            title="p95 latency"
            data={latencyChartData}
            color="var(--color-primary)"
            valueFormatter={(v) => `${Math.round(v)}ms`}
            summaryValue={comparison.latencyMs.p95After}
            yDomain={[0, null]}
            yFormat={(v) => `${Math.round(v)} ms`}
            markers={comparison.markers}
            appId={page.params.app_id ?? ""}
            highlightDeploymentId={deployment.id}
            loading={comparisonLoading}
          />
          <ChartCard
            title="Throughput"
            data={throughputChartData}
            color="var(--color-chart-2)"
            valueFormatter={(v) => `${v.toFixed(1)}/min`}
            summaryValue={comparison.throughputPerMin.after}
            yDomain={[0, null]}
            yFormat={(v) => `${Math.round(v)}/m`}
            markers={comparison.markers}
            appId={page.params.app_id ?? ""}
            highlightDeploymentId={deployment.id}
            loading={comparisonLoading}
          />
        </div>
      {/if}
    </section>

    <div
      class="grid items-start gap-8 border-t pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-10"
    >
      <section class="space-y-3" aria-label="Explore telemetry">
        <h2 class="text-sm font-medium">Explore telemetry</h2>
        <div class="flex flex-wrap gap-2">
          <Button href={tracesHref} variant="outline" size="sm">
            Traces
            <IconArrowUpRight data-slot="button-icon" />
          </Button>
          <Button href={errorTracesHref} variant="outline" size="sm">
            Error traces
            <IconArrowUpRight data-slot="button-icon" />
          </Button>
          <Button href={logsHref} variant="outline" size="sm">
            Logs
            <IconArrowUpRight data-slot="button-icon" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onclick={() => {
              void chat.openContext($state.snapshot(deploymentChatContext), {
                prefill: `Did ${deployment.service} ${deployment.version} correlate with any errors or latency changes? `,
              });
            }}
          >
            <IconSparkle data-slot="button-icon" />
            Ask Scout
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
                <span class="shrink-0 text-xs text-muted-foreground tabular-nums">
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
