<script lang="ts">
  import { goto, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { startAutoRefresh } from "$lib/browser/auto-refresh";
  import { createNowStore } from "$lib/stores/now";
  import { Button } from "@repo/components/ui/button";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import * as HoverCard from "@repo/components/ui/hover-card";
  import { toast } from "@repo/components/ui/sonner";
  import { formatDuration } from "@repo/utils";
  import {
    IconAlertTriangle,
    IconArrowRight,
    IconCopy,
    IconDots,
    IconExternalLink,
    IconPencil,
    IconPlayerPause,
    IconPlayerPlay,
    IconTrash,
  } from "@tabler/icons-svelte";
  import { onMount } from "svelte";

  import PageContainer from "../../_components/page-container/page-container.svelte";
  import CreateEditUptimeMonitor from "../_components/create-edit-uptime-monitor.svelte";
  import DeleteUptimeMonitorDialog from "../_components/delete-uptime-monitor-dialog.svelte";
  import ToggleUptimeMonitorPausedDialog from "../_components/toggle-uptime-monitor-paused-dialog.svelte";
  import {
    uptimeRegionLabels,
    uptimeStatusDot,
    uptimeStatusLabels,
    uptimeStatusOf,
  } from "../_components/uptime-status";

  let { data } = $props();

  const nowStore = createNowStore(1000);
  let editOpen = $state(false);
  let pauseOpen = $state(false);
  let deleteOpen = $state(false);
  let activeHover = $state<string | null>(null);

  const monitor = $derived(data.monitor);
  const history = $derived(data.history);
  const incidents = $derived(data.incidents ?? []);
  const status = $derived(uptimeStatusOf(monitor));
  const regions = $derived(
    monitor.regions.toSorted((left, right) =>
      left.region.localeCompare(right.region),
    ),
  );
  const destinationNames = $derived(
    monitor.destinationIds
      .map((id) =>
        data.destinations.find((destination) => destination.id === id),
      )
      .filter((destination) => destination !== undefined),
  );

  onMount(() =>
    startAutoRefresh({ refresh: () => invalidateAll(), intervalMs: 10_000 }),
  );

  const formatRelativeTime = (value: Date | string | null) => {
    if (!value) return "never";
    const seconds = Math.max(
      Math.floor(($nowStore - new Date(value).getTime()) / 1000),
      0,
    );
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const formatAbsoluteTime = (value: Date | string | null) =>
    value
      ? new Intl.DateTimeFormat(undefined, {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(value))
      : "—";

  const formatPercent = (value: number | null) =>
    value === null ? "—" : `${value.toFixed(2)}%`;

  const errorLabels: Record<string, string> = {
    timeout: "Timed out",
    dns: "DNS lookup failed",
    tls: "TLS error",
    connect: "Couldn't connect",
    status: "Unexpected status",
    keyword: "Keyword check failed",
    internal: "Prober error",
  };

  const bucketStyles = {
    up: { label: "Up", color: "bg-emerald-500" },
    degraded: { label: "Some failures", color: "bg-amber-500" },
    down: { label: "Down", color: "bg-destructive" },
    empty: { label: "No data", color: "bg-muted-foreground/20" },
  };

  const p95Today = $derived.by(() => {
    const values = history.buckets
      .map((bucket) => bucket.p95Ms)
      .filter((value) => value !== null);
    return values.length === 0 ? null : Math.max(...values);
  });

  const activityRows = $derived(
    (data.incidentEvents ?? []).slice(0, 12).map((event) => ({
      id: event.id,
      occurredAt: event.occurredAt,
      title:
        event.eventType === "incident.opened"
          ? "Incident opened"
          : event.eventType === "incident.resolved"
            ? "Incident resolved"
            : event.eventType === "incident.dismissed"
              ? "Incident dismissed"
              : event.eventType === "uptime.recovered"
                ? "Back up"
                : "Went down",
      detail: event.incidentTitle,
      tone:
        event.eventType === "uptime.recovered" ||
        event.eventType === "incident.resolved"
          ? "healthy"
          : event.eventType === "incident.dismissed"
            ? "muted"
            : "critical",
      incidentId: event.incidentId,
    })),
  );

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(monitor.url);
      toast.success("URL copied.");
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };
</script>

<PageContainer
  title={monitor.name}
  back={{ href: `/a/${page.params.app_id}/uptime`, title: "Uptime" }}
  contentClass="px-4 py-6 sm:px-6 sm:py-7"
>
  {#snippet actions()}
    <CreateEditUptimeMonitor
      uptimeMonitor={monitor}
      destinations={data.destinations}
      bind:open={editOpen}
    />
    <DeleteUptimeMonitorDialog
      uptimeMonitor={monitor}
      bind:open={deleteOpen}
      onSuccess={() => goto(resolve(`/a/${page.params.app_id}/uptime`))}
    />
    <ToggleUptimeMonitorPausedDialog
      uptimeMonitor={monitor}
      bind:open={pauseOpen}
    />

    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label="Manage uptime monitor"
            ><IconDots data-slot="button-icon" /></Button
          >
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" class="w-48">
        <DropdownMenu.Item onSelect={() => void copyUrl()}>
          <IconCopy /> Copy URL
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          onSelect={() => queueMicrotask(() => (editOpen = true))}
        >
          <IconPencil />
          Edit
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => queueMicrotask(() => (pauseOpen = true))}
        >
          {#if monitor.isPaused}
            <IconPlayerPlay />
            Resume
          {:else}
            <IconPlayerPause />
            Pause
          {/if}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          variant="destructive"
          onSelect={() => queueMicrotask(() => (deleteOpen = true))}
        >
          <IconTrash />
          Delete
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/snippet}

  <div class="flex w-full max-w-5xl flex-col gap-8">
    <section
      class="flex flex-wrap items-end justify-between gap-6"
      aria-label="Uptime status"
    >
      <div class="min-w-0 space-y-2">
        <div class="flex flex-wrap items-center gap-3">
          <span class="inline-flex items-center gap-2 text-sm font-medium">
            <span class={`size-2 rounded-full ${uptimeStatusDot[status]}`}
            ></span>
            {uptimeStatusLabels[status]}
          </span>
          {#if monitor.statusChangedAt && status !== "pending" && status !== "paused"}
            <span class="text-sm text-muted-foreground"
              >since {formatRelativeTime(monitor.statusChangedAt)}</span
            >
          {/if}
        </div>
        <!-- eslint-disable svelte/no-navigation-without-resolve -->
        <a
          href={monitor.url}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex max-w-full items-center gap-1.5 font-mono text-sm text-muted-foreground hover:text-foreground"
        >
          <span class="truncate">{monitor.method} {monitor.url}</span>
          <IconExternalLink class="size-3.5 shrink-0" />
        </a>
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
      </div>
      <dl class="flex gap-8 text-sm">
        <div>
          <dt class="text-muted-foreground">Uptime 24h</dt>
          <dd class="text-lg font-medium tabular-nums">
            {formatPercent(history.uptime24h)}
          </dd>
        </div>
        <div>
          <dt class="text-muted-foreground">Uptime 7d</dt>
          <dd class="text-lg font-medium tabular-nums">
            {formatPercent(history.uptime7d)}
          </dd>
        </div>
        <div>
          <dt class="text-muted-foreground">p95 today</dt>
          <dd class="text-lg font-medium tabular-nums">
            {p95Today === null ? "—" : `${p95Today} ms`}
          </dd>
        </div>
      </dl>
    </section>

    {#if incidents.length > 0}
      <a
        href={resolve(`/a/${page.params.app_id}/incidents/${incidents[0].id}`)}
        class="flex flex-wrap items-center gap-3 border-l-2 border-destructive bg-destructive/5 px-4 py-3 text-sm transition-colors hover:bg-destructive/10"
      >
        <IconAlertTriangle class="size-4 shrink-0 text-destructive" />
        <span class="font-medium"
          >{incidents.length} open incident{incidents.length === 1
            ? ""
            : "s"}</span
        >
        <span class="text-muted-foreground"
          >Opened {formatRelativeTime(incidents[0].openedAt)}</span
        >
        <span class="ml-auto inline-flex items-center gap-2"
          >View incident <IconArrowRight class="size-4" /></span
        >
      </a>
    {/if}

    <section class="space-y-4" aria-label="Last 24 hours">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-sm font-medium">Last 24 hours</h2>
        <div class="flex flex-wrap items-center gap-3">
          {#each Object.values(bucketStyles) as style (style.label)}
            <span
              class="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
              ><span class={`size-1.5 rounded-sm ${style.color}`}
              ></span>{style.label}</span
            >
          {/each}
        </div>
      </div>
      {#if history.buckets.every((bucket) => bucket.total === 0)}
        <div
          class="flex h-12 items-center justify-center rounded-md bg-muted/40 text-sm text-muted-foreground"
        >
          {monitor.isPaused
            ? "Monitoring is paused."
            : "The first checks run within a minute of creating a monitor."}
        </div>
      {:else}
        <div class="flex h-9 items-stretch gap-0.5">
          {#each history.buckets as bucket (bucket.startAt)}
            {@const hoverId = `bucket:${bucket.startAt}`}
            <HoverCard.Root
              open={activeHover === hoverId}
              openDelay={50}
              closeDelay={0}
              onOpenChange={(open) => (activeHover = open ? hoverId : null)}
            >
              <HoverCard.Trigger
                type="button"
                class={`min-w-0 flex-1 cursor-help rounded-sm ${bucketStyles[bucket.status].color}`}
                aria-label={`${bucketStyles[bucket.status].label} from ${formatAbsoluteTime(bucket.startAt)}`}
              ></HoverCard.Trigger>
              <HoverCard.Content class="w-64 space-y-2 text-sm" side="top">
                <p class="text-muted-foreground">
                  {formatAbsoluteTime(bucket.startAt)} – {formatAbsoluteTime(
                    bucket.endAt,
                  )}
                </p>
                {#if bucket.total === 0}
                  <p class="font-medium">No checks</p>
                {:else}
                  <p class="font-medium">
                    {bucket.total - bucket.failed} of {bucket.total} checks passed
                  </p>
                  {#if bucket.p95Ms !== null}
                    <p class="text-muted-foreground">p95 {bucket.p95Ms} ms</p>
                  {/if}
                {/if}
              </HoverCard.Content>
            </HoverCard.Root>
          {/each}
        </div>
        <div class="flex justify-between text-xs text-muted-foreground">
          <span>{formatAbsoluteTime(history.buckets[0]?.startAt ?? null)}</span
          ><span>Now</span>
        </div>
      {/if}
    </section>

    <section class="space-y-3" aria-label="Regions">
      <h2 class="text-sm font-medium">Regions</h2>
      {#if regions.length === 0}
        <p class="text-sm text-muted-foreground">No region has reported yet.</p>
      {:else}
        <div class="divide-y rounded-lg border">
          {#each regions as region (region.region)}
            <div
              class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm"
            >
              <span class="inline-flex min-w-48 items-center gap-2 font-medium">
                <span
                  class={`size-1.5 rounded-full ${region.lastOk ? "bg-emerald-500" : "bg-destructive"}`}
                ></span>
                {uptimeRegionLabels[region.region] ?? region.region}
                <span
                  class="font-mono text-xs font-normal text-muted-foreground"
                  >{region.colo}</span
                >
              </span>
              <span class="text-muted-foreground tabular-nums">
                {#if region.lastOk}
                  {region.lastStatusCode ?? "OK"} · {region.lastDurationMs} ms
                {:else}
                  {errorLabels[region.lastError ?? ""] ??
                    "Failed"}{region.lastStatusCode
                    ? ` (${region.lastStatusCode})`
                    : ""}
                  {#if region.consecutiveFailures > 1}· {region.consecutiveFailures}
                    failures in a row{/if}
                {/if}
              </span>
              <span
                class="ml-auto text-xs text-muted-foreground"
                title={formatAbsoluteTime(region.lastCheckedAt)}
                >{formatRelativeTime(region.lastCheckedAt)}</span
              >
            </div>
          {/each}
        </div>
      {/if}
    </section>

    <div
      class="grid items-start gap-8 border-t pt-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-10"
    >
      <section aria-label="Recent activity">
        <h2 class="mb-3 text-sm font-medium">Recent activity</h2>
        {#if activityRows.length === 0}
          <p class="py-3 text-sm text-muted-foreground">No incidents yet.</p>
        {:else}
          <div class="divide-y">
            {#each activityRows as activity (activity.id)}
              <div class="flex items-start gap-3 py-3">
                <span
                  class={`mt-1.5 size-1.5 shrink-0 rounded-full ${activity.tone === "healthy" ? "bg-emerald-500" : activity.tone === "muted" ? "bg-muted-foreground/40" : "bg-destructive"}`}
                ></span>
                <div class="min-w-0 flex-1">
                  {#if activity.incidentId}<a
                      class="text-sm font-medium hover:underline"
                      href={resolve(
                        `/a/${page.params.app_id}/incidents/${activity.incidentId}`,
                      )}>{activity.title}</a
                    >
                  {:else}<p class="text-sm">{activity.title}</p>{/if}
                  {#if activity.detail}<p
                      class="truncate text-sm text-muted-foreground"
                    >
                      {activity.detail}
                    </p>{/if}
                </div>
                <span
                  class="shrink-0 text-xs text-muted-foreground"
                  title={formatAbsoluteTime(activity.occurredAt)}
                  >{formatRelativeTime(activity.occurredAt)}</span
                >
              </div>
            {/each}
          </div>
        {/if}
      </section>
      <section aria-label="Configuration">
        <h2 class="mb-3 text-sm font-medium">Configuration</h2>
        <dl class="space-y-4 text-sm">
          <div class="flex items-center justify-between gap-4">
            <dt class="text-muted-foreground">Check every</dt>
            <dd>{formatDuration(monitor.intervalSeconds)}</dd>
          </div>
          <div class="flex items-center justify-between gap-4">
            <dt class="text-muted-foreground">Expected status</dt>
            <dd class="font-mono">{monitor.expectedStatus.join(", ")}</dd>
          </div>
          {#if monitor.keyword}
            <div class="flex items-center justify-between gap-4">
              <dt class="text-muted-foreground">
                {monitor.keywordMode === "contains"
                  ? "Body contains"
                  : "Body doesn't contain"}
              </dt>
              <dd class="truncate font-mono">{monitor.keyword}</dd>
            </div>
          {/if}
          <div class="flex items-center justify-between gap-4">
            <dt class="text-muted-foreground">Timeout</dt>
            <dd>{monitor.timeoutMs / 1000}s</dd>
          </div>
          <div class="flex items-center justify-between gap-4">
            <dt class="text-muted-foreground">Down / up after</dt>
            <dd>
              {monitor.failuresToDown} failed / {monitor.successesToUp} passing
            </dd>
          </div>
          <div class="flex items-start justify-between gap-4">
            <dt class="text-muted-foreground">Notifications</dt>
            <dd class="min-w-0 space-y-1 text-right">
              {#if destinationNames.length === 0}
                <span class="text-muted-foreground">None selected</span>
              {:else}
                {#each destinationNames as destination (destination.id)}
                  <!-- eslint-disable svelte/no-navigation-without-resolve -->
                  <a
                    class="block break-words underline underline-offset-4 hover:text-primary"
                    href={`${resolve(`/a/${page.params.app_id}/settings/notification-destinations`)}#${encodeURIComponent(destination.id)}`}
                    >{destination.name}</a
                  >
                  <!-- eslint-enable svelte/no-navigation-without-resolve -->
                {/each}
              {/if}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  </div>
</PageContainer>
