<script lang="ts">
  import { goto, invalidate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { deleteHostCommand, updateHostCommand } from "$lib/api/agents.remote";
  import { startAutoRefresh } from "$lib/browser/auto-refresh";
  import * as AlertDialog from "@repo/components/ui/alert-dialog";
  import { Button } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as Dialog from "@repo/components/ui/dialog";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import { FieldDescription } from "@repo/components/ui/field";
  import { Input } from "@repo/components/ui/input";
  import { Label } from "@repo/components/ui/label";
  import * as Select from "@repo/components/ui/select";
  import { toast } from "@repo/components/ui/sonner";
  import * as Table from "@repo/components/ui/table";
  import {
    IconDots,
    IconInfoCircleFilled,
    IconPencil,
    IconTrash,
  } from "@tabler/icons-svelte";
  import { onMount } from "svelte";

  import PageContainer from "../../_components/page-container/page-container.svelte";
  import ChartCard from "../../overview/_components/chart-card.svelte";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();
  const timeOptions = ["1h", "4h", "24h", "7d"] as const;

  let updatingTime = $state(false);
  let editOpen = $state(false);
  let deleteOpen = $state(false);
  let saving = $state(false);
  let deleting = $state(false);
  let displayName = $state("");
  let environment = $state("");

  let pending = $state(true);
  let refreshing = $state(false);
  let metricsFailed = $state(false);
  let snapshot = $state.raw<{
    hostId: string;
    time: PageData["time"];
    metrics: Extract<Awaited<PageData["metrics"]>, { success: true }>["data"];
  }>();
  const metrics = $derived(
    snapshot?.hostId === data.host.id && snapshot.time === data.time
      ? snapshot.metrics
      : undefined,
  );
  const hostName = $derived(metrics?.hostName || data.host.hostName);
  const hostEnvironment = $derived(
    data.host.environment || metrics?.reportedEnvironment || "production",
  );
  const dependency = $derived(`app:host:${data.appId}:${data.host.id}`);

  $effect(() => {
    const { id: hostId } = data.host;
    const { time, metrics: metricsPromise } = data;
    let active = true;
    pending = true;
    metricsFailed = false;
    void metricsPromise.then(
      (result) => {
        if (!active) return;
        if (result.success) snapshot = { hostId, time, metrics: result.data };
        metricsFailed = !result.success;
        pending = false;
      },
      () => {
        if (!active) return;
        metricsFailed = true;
        pending = false;
      },
    );
    return () => {
      active = false;
    };
  });

  const refresh = async () => {
    if (pending || refreshing || updatingTime || saving || deleting) return;
    refreshing = true;
    try {
      await invalidate(dependency);
    } catch {
      metricsFailed = true;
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

  const updateTime = async (time: PageData["time"]) => {
    if (updatingTime || time === data.time) return;
    updatingTime = true;
    try {
      const url = new URL(
        resolve("/(dashboard)/a/[app_id]/hosts/[host_id]", {
          app_id: data.appId,
          host_id: data.host.id,
        }),
        location.origin,
      );
      url.searchParams.set("t", time);
      // The route is resolved before its time-range query string is appended.
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      await goto(url, { noScroll: true, keepFocus: true });
    } finally {
      updatingTime = false;
    }
  };

  const save = async () => {
    saving = true;
    try {
      const result = await updateHostCommand({
        id: data.host.id,
        displayName,
        environment,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      editOpen = false;
      await invalidate(dependency);
      toast.success("Host properties updated.");
    } catch {
      toast.error("Failed to update host properties.");
    } finally {
      saving = false;
    }
  };

  const remove = async () => {
    deleting = true;
    try {
      const result = await deleteHostCommand(data.host.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Host deleted.");
      await goto(resolve(`/a/${data.appId}/hosts`));
    } catch {
      toast.error("Failed to delete host.");
    } finally {
      deleting = false;
    }
  };

  const formatPercent = (value: number | null) =>
    value === null ? "—" : `${value.toFixed(0)}%`;

  const formatStorage = (value: number | null) => {
    if (value === null || !Number.isFinite(value)) return "—";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const exponent = Math.min(
      Math.floor(Math.log(Math.max(value, 1)) / Math.log(1024)),
      units.length - 1,
    );

    return `${(value / 1024 ** exponent).toFixed(exponent < 3 ? 0 : 1)} ${units[exponent]}`;
  };

  const chartPoints = (
    key: "cpuUtilization" | "memoryUtilization" | "diskUsedBytes" | "load1m",
  ) =>
    (metrics?.series ?? []).flatMap((point) => {
      const value = point[key];
      return value === null
        ? []
        : [{ timestamp: new Date(point.timestamp), value }];
    });

  const cpuData = $derived(chartPoints("cpuUtilization"));
  const memoryData = $derived(chartPoints("memoryUtilization"));
  const diskData = $derived(chartPoints("diskUsedBytes"));
  const loadData = $derived(chartPoints("load1m"));

  const details = $derived([
    ["System hostname", hostName],
    ["Host ID", data.host.hostId],
    ["Operating system", metrics?.operatingSystem || data.host.operatingSystem],
    ["Architecture", metrics?.architecture || data.host.architecture],
    ["Agent version", metrics?.agentVersion || data.host.agentVersion],
    ["Latest agent version", data.host.latestAgentVersion],
    ["Installed", new Date(data.host.installedAt).toLocaleString()],
    ["Reported environment", metrics?.reportedEnvironment ?? "—"],
  ]);
</script>

<PageContainer
  title={data.host.displayName}
  back={{ href: resolve(`/a/${data.appId}/hosts`), title: "Hosts" }}
  contentClass="px-4 py-6 sm:px-6 sm:py-7"
>
  {#snippet actions()}
    <Select.Root
      type="single"
      value={data.time}
      onValueChange={(value) => {
        if (value) void updateTime(value as PageData["time"]);
      }}
    >
      <Select.Trigger
        aria-label="Time range"
        class="@min-[38rem]/page-header:hidden"
        disabled={updatingTime}
      >
        Last {data.time}
      </Select.Trigger>
      <Select.Content>
        {#each timeOptions as option (option)}
          <Select.Item value={option} label={`Last ${option}`} />
        {/each}
      </Select.Content>
    </Select.Root>
    <div
      class="hidden gap-1 rounded-lg border bg-secondary p-0.75 @min-[38rem]/page-header:flex"
      role="group"
      aria-label="Time range"
    >
      {#each timeOptions as time (time)}
        <Button
          class="h-6"
          variant={data.time === time ? "default" : "ghost"}
          size="sm"
          aria-pressed={data.time === time}
          disabled={updatingTime}
          onclick={() => void updateTime(time)}>{time}</Button
        >
      {/each}
    </div>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label="Manage host"
          >
            <IconDots data-slot="button-icon" />
          </Button>
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" class="w-40">
        <DropdownMenu.Item
          onSelect={() =>
            queueMicrotask(() => {
              displayName = data.host.displayName;
              environment = hostEnvironment;
              editOpen = true;
            })}
        >
          <IconPencil />
          Edit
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

  <div class="flex w-full max-w-5xl flex-col gap-8" data-testid="host-detail">
    <section class="space-y-2" aria-label="Host status">
      <div class="flex flex-wrap items-center gap-3">
        <span class="inline-flex items-center gap-2 text-sm font-medium">
          <span
            aria-hidden="true"
            class={`size-2 rounded-full ${metrics?.reporting ? "bg-emerald-500" : metrics?.lastSeen ? "bg-amber-500" : "bg-muted-foreground/50"}`}
          ></span>
          {metrics
            ? metrics.reporting
              ? "Reporting"
              : metrics.lastSeen
                ? "Not reporting"
                : Date.now() - data.host.installedAt.getTime() < 15 * 60_000
                  ? "Awaiting first data"
                  : "No recent data"
            : metricsFailed
              ? "Status unavailable"
              : "Loading status"}
        </span>
        {#if metrics?.lastSeen}
          <span class="text-sm text-muted-foreground">
            Last reported <time datetime={metrics.lastSeen}
              >{new Date(metrics.lastSeen).toLocaleString()}</time
            >
          </span>
        {/if}
      </div>
      <p
        class="flex flex-wrap gap-1 text-sm wrap-anywhere text-muted-foreground"
      >
        {#if hostName !== data.host.displayName}
          <span>{hostName}</span>
          <span aria-hidden="true">·</span>
        {/if}
        <span>{hostEnvironment}</span>
      </p>
      {#if metrics?.updateAvailable}
        <p class="text-sm text-amber-700 dark:text-amber-300">
          Agent {data.host.latestAgentVersion} available. This host is running {metrics.agentVersion}.
        </p>
      {/if}
    </section>

    {#if metricsFailed}
      <div
        class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        role="status"
      >
        <span
          >{metrics
            ? "Host metrics could not be refreshed. Showing the last update."
            : "Host metrics could not be loaded."}</span
        >
        <Button
          size="sm"
          variant="outline"
          loading={refreshing}
          onclick={refresh}>Retry</Button
        >
      </div>
    {/if}

    <section class="space-y-4" aria-labelledby="host-metrics-title">
      <h2 id="host-metrics-title" class="text-sm font-medium">Metrics</h2>
      {#if cpuData.length + memoryData.length + diskData.length + loadData.length > 0}
        <div class="grid gap-3 lg:grid-cols-2">
          <ChartCard
            title="CPU utilization"
            data={cpuData}
            summaryValue={metrics?.cpuUtilization ?? null}
            valueFormatter={formatPercent}
            yFormat={formatPercent}
            yDomain={[0, 100]}
            loading={updatingTime}
          />
          <ChartCard
            title="Memory utilization"
            data={memoryData}
            color="var(--color-chart-2)"
            summaryValue={metrics?.memoryUtilization ?? null}
            valueFormatter={formatPercent}
            yFormat={formatPercent}
            yDomain={[0, 100]}
            loading={updatingTime}
          />
          <ChartCard
            title="Disk space used"
            data={diskData}
            color="var(--color-chart-3)"
            summaryValue={metrics?.diskUsedBytes ?? null}
            summaryFormatter={(value) =>
              `${formatStorage(value)} / ${formatStorage(metrics?.diskTotalBytes ?? null)}`}
            valueFormatter={formatStorage}
            yFormat={formatStorage}
            yDomain={[0, null]}
            loading={updatingTime}
          />
          <ChartCard
            title="1 minute load average"
            data={loadData}
            color="var(--color-chart-4)"
            summaryValue={metrics?.load1m ?? null}
            valueFormatter={(value) => value.toFixed(2)}
            yFormat={(value) => value.toFixed(1)}
            yDomain={[0, null]}
            loading={updatingTime}
          />
        </div>
      {:else if pending || !metricsFailed}
        <p
          class="flex min-h-12 items-center justify-center rounded-md bg-muted/40 px-3 text-center text-sm text-muted-foreground"
          role="status"
        >
          {pending ? "Loading metrics…" : "No metrics in this time range."}
        </p>
      {/if}
    </section>

    <div
      class="grid items-start gap-8 border-t pt-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-10"
    >
      <section aria-labelledby="host-filesystems-title">
        <h2 id="host-filesystems-title" class="mb-3 text-sm font-medium">
          Filesystems
        </h2>
        {#if metrics?.filesystems.length}
          <Card.Root class="gap-0 overflow-hidden p-0 shadow-xs">
            <Table.Root>
              <Table.Header>
                <Table.Row class="hover:bg-transparent">
                  <Table.Head class="pl-4 font-normal">Mount point</Table.Head>
                  <Table.Head class="text-right font-normal">Usage</Table.Head>
                  <Table.Head class="pr-4 text-right font-normal"
                    >Used / total</Table.Head
                  >
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {#each metrics.filesystems as filesystem (filesystem.device)}
                  <Table.Row>
                    <Table.Cell class="max-w-36 pl-4 whitespace-normal">
                      <p class="font-medium wrap-anywhere">
                        {filesystem.mountpoint}
                      </p>
                      <p class="text-xs wrap-anywhere text-muted-foreground">
                        {filesystem.device} · {filesystem.type}
                      </p>
                    </Table.Cell>
                    <Table.Cell class="text-right tabular-nums"
                      >{formatPercent(filesystem.utilization)}</Table.Cell
                    >
                    <Table.Cell class="pr-4 text-right tabular-nums">
                      {formatStorage(filesystem.usedBytes)} / {formatStorage(
                        filesystem.totalBytes,
                      )}
                    </Table.Cell>
                  </Table.Row>
                {/each}
              </Table.Body>
            </Table.Root>
          </Card.Root>
        {:else if pending || metrics}
          <p class="py-3 text-sm text-muted-foreground">
            {pending && !metrics
              ? "Loading filesystems…"
              : "No writable filesystems are reporting."}
          </p>
        {/if}
      </section>
      <section aria-labelledby="host-details-title">
        <h2 id="host-details-title" class="mb-3 text-sm font-medium">
          Host details
        </h2>
        <dl class="space-y-4 text-sm">
          {#each details as [label, value] (label)}
            <div class="flex items-start justify-between gap-4">
              <dt class="shrink-0 text-muted-foreground">{label}</dt>
              <dd class="min-w-0 text-right wrap-anywhere">{value}</dd>
            </div>
          {/each}
        </dl>
      </section>
    </div>
  </div>
</PageContainer>

<Dialog.Root bind:open={editOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Edit host properties</Dialog.Title>
      <Dialog.Description>
        Change how this host is identified inside Orvo.
      </Dialog.Description>
    </Dialog.Header>
    <div class="grid gap-4">
      <div class="grid gap-2">
        <Label for="host-display-name">Display name</Label>
        <Input id="host-display-name" bind:value={displayName} maxlength={80} />
      </div>
      <div class="grid gap-2">
        <Label for="host-environment">Environment</Label>
        <Input
          id="host-environment"
          bind:value={environment}
          maxlength={64}
          aria-describedby="host-environment-description"
        />
        <FieldDescription
          id="host-environment-description"
          class="flex items-start gap-1.5 text-sm"
        >
          <IconInfoCircleFilled class="mt-0.5 size-4 shrink-0" />
          <span>The installed agent keeps its configured environment.</span>
        </FieldDescription>
      </div>
    </div>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (editOpen = false)}
        >Cancel</Button
      >
      <Button
        loading={saving}
        disabled={!displayName.trim() || !environment.trim()}
        onclick={save}>Save changes</Button
      >
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<AlertDialog.Root bind:open={deleteOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Delete {data.host.displayName}?</AlertDialog.Title>
      <AlertDialog.Description>
        This revokes the host's ingestion key and removes it from Hosts. The
        agent must be enrolled again to report to Orvo. Existing telemetry
        remains until its normal retention period ends.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        variant="destructive"
        disabled={deleting}
        onclick={remove}
      >
        Delete host
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
