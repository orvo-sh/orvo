<script lang="ts">
  import { invalidate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { startAutoRefresh } from "$lib/browser/auto-refresh";
  import { cn } from "@repo/components";
  import { Badge } from "@repo/components/ui/badge";
  import { Button } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as Tabs from "@repo/components/ui/tabs";
  import {
    IconAlertTriangle,
    IconChecks,
    IconCircleFilled,
    IconClock,
    IconList,
  } from "@tabler/icons-svelte";
  import { onMount } from "svelte";

  import PaginatedList from "../_components/paginated-list.svelte";
  import PageContainer from "../_components/page-container/page-container.svelte";
  import type { PageData } from "./$types";
  import AddHostDialog from "./_components/add-host-dialog.svelte";

  let { data }: { data: PageData } = $props();

  const statuses = [
    {
      id: "all",
      label: "All",
      icon: IconList,
      countClass:
        "border-primary/40 bg-primary/10 text-blue-800 dark:text-blue-300",
    },
    {
      id: "reporting",
      label: "Reporting",
      icon: IconChecks,
      countClass:
        "border-green-600/40 bg-green-600/10 text-green-800 dark:text-green-300",
    },
    {
      id: "offline",
      label: "Not reporting",
      icon: IconAlertTriangle,
      countClass:
        "border-amber-600/40 bg-amber-600/10 text-amber-800 dark:text-amber-300",
    },
    {
      id: "waiting",
      label: "No data",
      icon: IconClock,
      countClass:
        "border-muted-foreground/30 bg-muted-foreground/7 text-muted-foreground",
    },
  ] as const;

  const statusBadgeClasses = {
    reporting:
      "border-green-600/20 bg-green-600/7 text-green-700 dark:text-green-300",
    offline:
      "border-amber-600/20 bg-amber-600/7 text-amber-800 dark:text-amber-300",
    waiting:
      "border-muted-foreground/20 bg-muted-foreground/7 text-muted-foreground",
  };

  let selectedStatus = $state<(typeof statuses)[number]["id"]>("all");
  let lastTelemetry = $state.raw<{
    appId: string;
    snapshot: NonNullable<PageData["telemetry"]>;
  }>();
  let refreshing = $state(false);

  const hasHosts = $derived(data.hosts.length > 0);
  const snapshot = $derived(
    data.telemetry ??
      (lastTelemetry?.appId === data.appId
        ? lastTelemetry.snapshot
        : undefined),
  );
  const telemetry = $derived(snapshot?.data);
  const checkedAt = $derived(snapshot?.checkedAt ?? 0);
  const telemetryFailed = $derived(hasHosts && !data.telemetry);

  $effect(() => {
    void data.appId;
    selectedStatus = "all";
  });

  $effect(() => {
    if (data.telemetry) {
      lastTelemetry = { appId: data.appId, snapshot: data.telemetry };
    }
  });

  const refresh = async () => {
    if (refreshing) return;

    refreshing = true;
    try {
      await invalidate(`app:host-inventory:${data.appId}`);
    } finally {
      refreshing = false;
    }
  };

  onMount(() =>
    startAutoRefresh({
      refresh,
      intervalMs: 10_000,
      refreshOnFocus: false,
    }),
  );

  const telemetryByHost = $derived(
    new Map(telemetry?.hosts.map((host) => [host.hostId, host])),
  );
  const hosts = $derived(
    data.hosts.map((installation) => {
      const metrics = telemetryByHost.get(installation.hostId);
      const lastSeen = metrics?.lastSeen;
      return {
        ...installation,
        hostName: metrics?.hostName || installation.hostName,
        environment:
          installation.environment || metrics?.environment || "production",
        operatingSystem:
          metrics?.operatingSystem || installation.operatingSystem,
        architecture: metrics?.architecture || installation.architecture,
        status: metrics?.reporting
          ? ("reporting" as const)
          : lastSeen
            ? ("offline" as const)
            : ("waiting" as const),
        metrics,
        lastSeen,
      };
    }),
  );
  const counts = $derived.by(() => {
    const totals = { all: hosts.length, reporting: 0, offline: 0, waiting: 0 };
    for (const host of hosts) totals[host.status]++;
    return totals;
  });
  const visibleHosts = $derived(
    selectedStatus === "all"
      ? hosts
      : hosts.filter((host) => host.status === selectedStatus),
  );

  const relativeTime = new Intl.RelativeTimeFormat("en", {
    numeric: "auto",
    style: "short",
  });
  const exactTime = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
  const formatLastReport = (timestamp: string) => {
    const seconds = Math.max(
      0,
      Math.floor((checkedAt - Date.parse(timestamp)) / 1000),
    );
    if (seconds < 60) return "Just now";
    if (seconds < 3600)
      return relativeTime.format(-Math.floor(seconds / 60), "minute");
    if (seconds < 86400)
      return relativeTime.format(-Math.floor(seconds / 3600), "hour");
    return relativeTime.format(-Math.floor(seconds / 86400), "day");
  };

  const formatStorage = (value: number) => {
    const units = ["B", "KB", "MB", "GB", "TB"];
    const exponent = Math.min(
      Math.floor(Math.log(Math.max(value, 1)) / Math.log(1024)),
      units.length - 1,
    );
    return `${(value / 1024 ** exponent).toFixed(exponent < 3 ? 0 : 1)} ${units[exponent]}`;
  };
</script>

{#snippet hostList()}
  {#if telemetryFailed}
    <div
      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"
      role="status"
    >
      <span
        >{telemetry
          ? "Telemetry refresh failed. Showing the last update."
          : "Host telemetry is unavailable."}</span
      >
      <Button size="sm" variant="outline" loading={refreshing} onclick={refresh}
        >Retry</Button
      >
    </div>
  {/if}

  <PaginatedList items={visibleHosts} scope={`${data.appId}:${selectedStatus}`}>
    {#snippet children(pagedItems)}
      <Card.Root
        data-empty={visibleHosts.length === 0 ? "true" : undefined}
        class="shadow-xs min-h-0 gap-0 divide-y overflow-y-auto rounded-xl p-0 data-empty:bg-transparent data-empty:shadow-none data-empty:ring-0"
      >
        {#each pagedItems as host (host.id)}
          <div
            class="flex shrink-0 items-center gap-2 px-2 py-2 transition-colors hover:bg-muted/50"
            data-testid="host-row"
          >
            <a
              class="flex min-w-0 flex-1 flex-col gap-1 rounded-lg px-2 py-0.5 pt-0.75"
              href={resolve(`/a/${data.appId}/hosts/${host.id}`)}
            >
              <div
                class="flex flex-wrap items-center gap-2 text-sm font-medium"
              >
                <span class="max-w-full truncate" title={host.displayName}
                  >{host.displayName}</span
                >
                <Badge
                  variant="outline"
                  class={cn(
                    "gap-0.5 pr-1.5 pl-0.75",
                    statusBadgeClasses[telemetry ? host.status : "waiting"],
                  )}
                >
                  <IconCircleFilled class="size-2.5" />
                  {telemetry
                    ? host.status === "reporting"
                      ? "Reporting"
                      : host.status === "offline"
                        ? "Not reporting"
                        : checkedAt - host.createdAt.getTime() < 15 * 60_000
                          ? "Awaiting first data"
                          : "No recent data"
                    : "Unavailable"}
                </Badge>
                {#if host.metrics?.updateAvailable}
                  <Badge
                    variant="outline"
                    class={statusBadgeClasses.offline}
                    title={`Agent ${host.metrics.agentVersion} · ${host.metrics.latestAgentVersion} available`}
                    >Agent update available</Badge
                  >
                {/if}
              </div>

              <div
                class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[0.8rem] text-muted-foreground"
              >
                <div class="flex min-w-0 flex-wrap gap-0.75 gap-y-1">
                  {#if host.hostName !== host.displayName}
                    <span class="max-w-full truncate" title={host.hostName}
                      >{host.hostName}</span
                    >
                    <span aria-hidden="true">·</span>
                  {/if}
                  <span
                    class="max-w-full truncate font-medium text-secondary-foreground"
                    title={host.environment}>{host.environment}</span
                  >
                  <span aria-hidden="true">·</span>
                  <span>{host.operatingSystem}/{host.architecture}</span>
                  {#if host.lastSeen}
                    {@const exact = exactTime.format(new Date(host.lastSeen))}
                    <span aria-hidden="true">·</span>
                    <span
                      >Last reported <time
                        datetime={host.lastSeen}
                        title={exact}
                        aria-label={exact}
                        class="font-medium text-secondary-foreground"
                        >{formatLastReport(host.lastSeen)}</time
                      ></span
                    >
                  {/if}
                </div>

                {#if host.metrics?.reporting}
                  {@const metrics = host.metrics}
                  <div class="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                    {#if metrics.cpuUtilization != null}
                      <span
                        >CPU <span class="font-medium text-secondary-foreground"
                          >{Math.round(metrics.cpuUtilization)}%</span
                        ></span
                      >
                    {/if}
                    {#if metrics.memoryUtilization != null}
                      <span
                        >Memory <span
                          class="font-medium text-secondary-foreground"
                          >{Math.round(metrics.memoryUtilization)}%</span
                        ></span
                      >
                    {/if}
                    {#if metrics.diskUsedBytes != null && metrics.diskTotalBytes != null && metrics.diskTotalBytes > 0}
                      <span
                        title={`${formatStorage(metrics.diskUsedBytes)} / ${formatStorage(metrics.diskTotalBytes)}`}
                        >Disk
                        <span class="font-medium text-secondary-foreground"
                          >{Math.round(
                            (100 * metrics.diskUsedBytes) /
                              metrics.diskTotalBytes,
                          )}%</span
                        >
                      </span>
                    {/if}
                    {#if metrics.load1m != null}
                      <span
                        >Load (1m) <span
                          class="font-medium text-secondary-foreground"
                          >{metrics.load1m.toFixed(2)}</span
                        ></span
                      >
                    {/if}
                  </div>
                {/if}
              </div>
            </a>
          </div>
        {:else}
          <div
            class="flex flex-col items-center pt-[5%] text-sm text-muted-foreground"
          >
            No hosts with this status.
          </div>
        {/each}
      </Card.Root>
    {/snippet}
  </PaginatedList>
{/snippet}

{#key data.appId}
  <PageContainer title="Hosts" contentClass="min-h-0 p-0! overflow-hidden">
    {#snippet actions()}
      <AddHostDialog />
    {/snippet}

    {#if !hasHosts}
      <div
        class="flex min-h-0 flex-1 flex-col overflow-hidden p-3"
        data-testid="hosts-empty"
      >
        <div
          class="flex flex-col items-center pt-[5%] text-sm text-muted-foreground"
        >
          No hosts yet.
        </div>
      </div>
    {:else}
      <Tabs.Root
        bind:value={selectedStatus}
        class="flex min-h-0 flex-1 flex-col gap-0"
      >
        <Tabs.List
          variant="line"
          class="flex h-13! w-full shrink-0 justify-start border-b px-3"
        >
          {#each statuses as status (status.id)}
            <Tabs.Trigger
              value={status.id}
              class="px-3 not-sm:flex-1 max-[360px]:px-1.5"
              disabled={status.id !== "all" && !telemetry}
            >
              <status.icon class="size-3.5 not-sm:hidden" />
              {status.label}
              <span
                class={cn(
                  "items-center justify-center rounded-sm border px-1 font-mono text-xs tabular-nums not-sm:hidden",
                  status.countClass,
                )}
              >
                {status.id === "all" || telemetry ? counts[status.id] : "—"}
              </span>
            </Tabs.Trigger>
          {/each}
        </Tabs.List>

        {#each statuses as status (status.id)}
          <Tabs.Content
            value={status.id}
            class="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3"
          >
            {#if selectedStatus === status.id}
              {@render hostList()}
            {/if}
          </Tabs.Content>
        {/each}
      </Tabs.Root>
    {/if}
  </PageContainer>
{/key}
