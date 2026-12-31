<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { startAutoRefresh } from "$lib/browser/auto-refresh";
  import { createNowStore } from "$lib/stores/now";
  import { cn } from "@repo/components";
  import { Badge } from "@repo/components/ui/badge";
  import { buttonVariants } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import { toast } from "@repo/components/ui/sonner";
  import * as Tabs from "@repo/components/ui/tabs";
  import { formatDuration } from "@repo/utils";
  import {
    IconAlertTriangle,
    IconChecks,
    IconCircle,
    IconCircleFilled,
    IconCopy,
    IconDotsVertical,
    IconList,
    IconPencilMinus,
    IconPlayerPause,
    IconPlayerPlay,
    IconPlus,
    IconTrash,
  } from "@tabler/icons-svelte";
  import { onMount } from "svelte";

  import PageContainer from "../_components/page-container/page-container.svelte";
  import PaginatedList from "../_components/paginated-list.svelte";
  import CreateEditUptimeMonitor from "./_components/create-edit-uptime-monitor.svelte";
  import DeleteUptimeMonitorDialog from "./_components/delete-uptime-monitor-dialog.svelte";
  import ToggleUptimeMonitorPausedDialog from "./_components/toggle-uptime-monitor-paused-dialog.svelte";
  import {
    uptimeStatusLabels,
    uptimeStatusOf,
  } from "./_components/uptime-status";

  type Tab = "all" | "up" | "down" | "paused";

  let { data } = $props();
  const nowStore = createNowStore(1000);

  let selected = $state<(typeof data.monitors)[number] | null>(null);
  let isEditOpen = $state(false);
  let isDeleteOpen = $state(false);
  let isPauseOpen = $state(false);

  const filterMonitors = (tab: Tab) =>
    data.monitors.filter((monitor) => {
      const status = uptimeStatusOf(monitor);
      if (tab === "up") return status === "up";
      if (tab === "down") return status === "down" || status === "degraded";
      if (tab === "paused") return status === "paused";
      return true;
    });

  const tabs = [
    {
      value: "all",
      label: "All",
      icon: IconList,
      tone: "border-primary/40 bg-primary/10 text-blue-800",
    },
    {
      value: "up",
      label: "Up",
      icon: IconChecks,
      tone: "border-green-600/40 bg-green-600/10 text-green-800",
    },
    {
      value: "down",
      label: "Down",
      icon: IconAlertTriangle,
      tone: "border-red-600/40 bg-red-600/10 text-red-800",
    },
    {
      value: "paused",
      label: "Paused",
      icon: IconPlayerPause,
      tone: "border-muted-foreground/30 bg-muted-foreground/7 text-muted-foreground",
    },
  ] as const;

  const statusBadgeTone = {
    up: "border-green-600/20 bg-green-600/7 text-green-700",
    degraded: "border-amber-600/20 bg-amber-600/7 text-amber-800",
    down: "border-red-600/20 bg-red-600/7 text-red-800",
    pending:
      "border-muted-foreground/20 bg-muted-foreground/7 text-muted-foreground",
    paused:
      "border-muted-foreground/20 bg-muted-foreground/7 text-muted-foreground",
  };

  const latestResponseMs = (monitor: (typeof data.monitors)[number]) => {
    const latest = monitor.regions.toSorted(
      (left, right) =>
        new Date(right.lastCheckedAt).getTime() -
        new Date(left.lastCheckedAt).getTime(),
    )[0];
    return latest?.lastDurationMs ?? null;
  };

  onMount(() =>
    startAutoRefresh({ refresh: () => invalidateAll(), intervalMs: 10_000 }),
  );
</script>

<PageContainer title="Uptime" contentClass="min-h-0 p-0! gap-2 overflow-hidden">
  {#snippet actions()}
    <CreateEditUptimeMonitor
      destinations={data.destinations}
      class={buttonVariants({ class: "hidden sm:flex" })}
    >
      <IconPlus />
      Create monitor
    </CreateEditUptimeMonitor>
    <CreateEditUptimeMonitor
      destinations={data.destinations}
      class={buttonVariants({ class: "sm:hidden", size: "icon" })}
    >
      <IconPlus />
    </CreateEditUptimeMonitor>
  {/snippet}

  <Tabs.Root value="all" class="flex min-h-0 flex-1 flex-col gap-0">
    <Tabs.List
      variant="line"
      class="flex h-13! w-full justify-start border-b px-3"
    >
      {#each tabs as tab (tab.value)}
        <Tabs.Trigger value={tab.value} class="px-3 not-sm:flex-1">
          <tab.icon class="size-3.5 not-sm:hidden" />
          {tab.label}
          <span
            class={cn(
              "items-center justify-center rounded-sm border px-1 font-mono text-xs tabular-nums not-sm:hidden",
              tab.tone,
            )}>{filterMonitors(tab.value).length}</span
          >
        </Tabs.Trigger>
      {/each}
    </Tabs.List>

    {#each tabs as tab (tab.value)}
      <Tabs.Content
        value={tab.value}
        class="flex min-h-0 flex-1 flex-col overflow-hidden p-3"
      >
        {@render monitorList(tab.value)}
      </Tabs.Content>
    {/each}
  </Tabs.Root>
</PageContainer>

{#snippet monitorList(tab: Tab)}
  {@const monitors = filterMonitors(tab)}
  <PaginatedList items={monitors} scope={`${page.params.app_id}:uptime:${tab}`}>
    {#snippet children(pagedItems)}
      <Card.Root
        data-empty={monitors.length === 0 ? "true" : undefined}
        class="min-h-0 gap-0 divide-y overflow-y-auto rounded-xl p-0 shadow-xs data-empty:bg-transparent data-empty:shadow-none data-empty:ring-0"
      >
        {#each pagedItems as monitor (monitor.id)}
          {@const status = uptimeStatusOf(monitor)}
          {@const responseMs = latestResponseMs(monitor)}
          <div
            class="flex shrink-0 items-center gap-2 px-2 py-2 transition-colors hover:bg-muted/50"
          >
            <a
              class="flex min-w-0 flex-1 flex-col gap-1 rounded-lg px-2 py-0.5 pt-0.75"
              href={resolve(`/a/${page.params.app_id}/uptime/${monitor.id}`)}
            >
              <div
                class="flex flex-wrap items-center gap-2 text-sm font-medium"
              >
                {monitor.name}
                <Badge
                  variant="outline"
                  class={cn("gap-0.5 pr-1.5 pl-0.75", statusBadgeTone[status])}
                >
                  {#if status === "paused" || status === "pending"}
                    <IconCircle class="size-2.5" />
                  {:else}
                    <IconCircleFilled class="size-2.5" />
                  {/if}
                  {uptimeStatusLabels[status]}
                </Badge>
              </div>
              <div
                class="flex flex-wrap gap-0.75 gap-y-1 text-[0.8rem] text-muted-foreground"
              >
                <span class="truncate font-mono text-secondary-foreground"
                  >{monitor.method} {monitor.url}</span
                >
                <span>· every {formatDuration(monitor.intervalSeconds)}</span>
                {#if responseMs !== null}
                  <span>· {responseMs} ms</span>
                {/if}
                {#if monitor.lastCheckedAt}
                  <span
                    >· checked {formatDuration(
                      Math.max(
                        0,
                        Math.floor(
                          ($nowStore -
                            new Date(monitor.lastCheckedAt).getTime()) /
                            1000,
                        ),
                      ),
                    )} ago</span
                  >
                {/if}
              </div>
            </a>

            <DropdownMenu.Root>
              <DropdownMenu.Trigger
                class={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                aria-label={`Open actions for ${monitor.name}`}
              >
                <IconDotsVertical />
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end" class="w-40">
                <DropdownMenu.Item
                  onSelect={async () => {
                    try {
                      await navigator.clipboard.writeText(monitor.url);
                      toast.success("URL copied.");
                    } catch {
                      toast.error("Failed to copy URL.");
                    }
                  }}
                >
                  <IconCopy class="size-3" />
                  Copy URL
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => {
                    selected = monitor;
                    queueMicrotask(() => (isPauseOpen = true));
                  }}
                >
                  {#if monitor.isPaused}
                    <IconPlayerPlay />
                    Resume
                  {:else}
                    <IconPlayerPause class="size-3" />
                    Pause
                  {/if}
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => {
                    selected = monitor;
                    queueMicrotask(() => (isEditOpen = true));
                  }}
                >
                  <IconPencilMinus class="size-3" />
                  Edit
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  variant="destructive"
                  onSelect={() => {
                    selected = monitor;
                    queueMicrotask(() => (isDeleteOpen = true));
                  }}
                >
                  <IconTrash class="size-3" />
                  Delete
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
        {:else}
          <div
            class="flex flex-col items-center gap-1 pt-[5%] text-muted-foreground"
          >
            {#if tab === "all"}
              <p>No uptime monitors yet.</p>
              <p class="text-sm">
                Add a URL and we'll check it from three regions.
              </p>
            {:else}
              No uptime monitors found.
            {/if}
          </div>
        {/each}
      </Card.Root>
    {/snippet}
  </PaginatedList>
{/snippet}

{#if selected}
  <DeleteUptimeMonitorDialog
    bind:open={isDeleteOpen}
    uptimeMonitor={selected}
  />
  <CreateEditUptimeMonitor
    bind:open={isEditOpen}
    uptimeMonitor={selected}
    destinations={data.destinations}
  />
  <ToggleUptimeMonitorPausedDialog
    bind:open={isPauseOpen}
    uptimeMonitor={selected}
  />
{/if}
