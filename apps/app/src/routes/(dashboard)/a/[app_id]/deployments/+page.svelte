<script lang="ts">
  import { goto, invalidate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { navigating, page } from "$app/state";
  import { startAutoRefresh } from "$lib/browser/auto-refresh";
  import type { TimeFilter } from "$lib/core/time-filter";
  import { onMount } from "svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";
  import { cn } from "@repo/components";
  import { Button, buttonVariants } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as Popover from "@repo/components/ui/popover";
  import * as Select from "@repo/components/ui/select";
  import * as Tabs from "@repo/components/ui/tabs";
  import {
    IconCheck,
    IconCircleDashed,
    IconFilter,
    IconHistory,
    IconList,
    IconX,
  } from "@tabler/icons-svelte";
  import PageContainer from "../_components/page-container/page-container.svelte";
  import TimeRangePicker from "../_components/time-range-picker.svelte";
  import DeploymentAuthor from "./_components/deployment-author.svelte";
  import DeploymentStatusBadge from "./_components/deployment-status-badge.svelte";

  let { data } = $props();

  const statuses = [
    {
      value: "all",
      label: "All",
      icon: IconList,
      countClass: "border-primary/40 bg-primary/10 text-blue-800",
    },
    {
      value: "success",
      label: "Success",
      icon: IconCheck,
      countClass: "border-green-600/40 bg-green-600/10 text-green-800",
    },
    {
      value: "failed",
      label: "Failed",
      icon: IconX,
      countClass: "border-red-600/40 bg-red-600/10 text-red-800",
    },
    {
      value: "in_progress",
      label: "In progress",
      icon: IconCircleDashed,
      countClass: "border-amber-600/40 bg-amber-600/10 text-amber-800",
    },
    {
      value: "rolled_back",
      label: "Rolled back",
      icon: IconHistory,
      countClass:
        "border-muted-foreground/30 bg-muted-foreground/7 text-muted-foreground",
    },
  ] as const;

  let refreshing = false;

  const navigateWithParams = async (updates: {
    page?: number;
    service?: string;
    environment?: string;
    status?: string;
    time?: TimeFilter | undefined;
  }) => {
    const params = new SvelteURLSearchParams();
    const nextService =
      updates.service !== undefined ? updates.service : data.filters.service;
    const nextEnvironment =
      updates.environment !== undefined
        ? updates.environment
        : data.filters.environment;
    const nextStatus =
      updates.status !== undefined ? updates.status : data.filters.status;
    const nextTime = "time" in updates ? updates.time : data.filters.time;
    const nextPage = updates.page ?? 1;

    if (nextService) params.set("service", nextService);
    if (nextEnvironment) params.set("environment", nextEnvironment);
    if (nextStatus && nextStatus !== "all") params.set("status", nextStatus);
    if (nextTime?.kind === "preset") {
      params.set("preset", nextTime.preset);
    } else if (nextTime?.kind === "range") {
      params.set("start", nextTime.start);
      params.set("end", nextTime.end);
    }
    if (nextPage > 1) params.set("page", String(nextPage));

    const query = params.toString();
    const target = `${resolve(`/a/${page.params.app_id}/deployments`)}${query ? `?${query}` : ""}`;
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    await goto(target, { keepFocus: true, noScroll: true });
  };

  const hasHeaderFilters = $derived(
    !!(data.filters.service || data.filters.environment || data.filters.time),
  );

  const formatRelativeTime = (value: string | Date) => {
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

  const formatAbsoluteTime = (value: string | Date) =>
    new Date(value).toLocaleString();

  const refreshList = async () => {
    if (refreshing || navigating.to) return;
    refreshing = true;
    try {
      await invalidate(`app:deployments:${page.params.app_id}`);
    } finally {
      refreshing = false;
    }
  };
  onMount(() =>
    startAutoRefresh({
      refresh: refreshList,
      intervalMs: 10_000,
      refreshOnFocus: false,
    }),
  );
</script>

{#snippet filters()}
  <Select.Root
    type="single"
    value={data.filters.service}
    onValueChange={(service) => void navigateWithParams({ service })}
  >
    <Select.Trigger aria-label="Filter by service" class="w-full min-w-0">
      <span class="truncate">{data.filters.service || "All services"}</span>
    </Select.Trigger>
    <Select.Content>
      <Select.Item value="" label="All services" />
      {#each data.facets.services as service (service)}
        <Select.Item value={service} label={service} />
      {/each}
    </Select.Content>
  </Select.Root>

  <Select.Root
    type="single"
    value={data.filters.environment}
    onValueChange={(environment) => void navigateWithParams({ environment })}
  >
    <Select.Trigger aria-label="Filter by environment" class="w-full min-w-0">
      <span class="truncate"
        >{data.filters.environment || "All environments"}</span
      >
    </Select.Trigger>
    <Select.Content>
      <Select.Item value="" label="All environments" />
      {#each data.facets.environments as environment (environment)}
        <Select.Item value={environment} label={environment} />
      {/each}
    </Select.Content>
  </Select.Root>

  <TimeRangePicker
    time={data.filters.time}
    emptyLabel="All time"
    onApply={(time) => void navigateWithParams({ time })}
  />

  {#if hasHeaderFilters}
    <Button
      variant="ghost"
      class="text-muted-foreground"
      onclick={() =>
        void navigateWithParams({
          service: "",
          environment: "",
          time: undefined,
        })}
    >
      Clear filters
    </Button>
  {/if}
{/snippet}

<PageContainer
  title="Deployments"
  contentClass="min-h-0 p-0! gap-2 overflow-hidden"
>
  {#snippet actions()}
    <div
      class="hidden items-center gap-2 @min-[64rem]/page-header:flex [&>[data-slot=select-trigger]]:max-w-44"
    >
      {@render filters()}
    </div>

    <div class="@min-[64rem]/page-header:hidden">
      <Popover.Root>
        <Popover.Trigger
          class={buttonVariants({
            variant: hasHeaderFilters ? "secondary" : "outline",
            class:
              "@max-[24rem]/page-header:size-8 @max-[24rem]/page-header:p-0",
          })}
        >
          <IconFilter />
          <span class="@max-[24rem]/page-header:sr-only">Filters</span>
        </Popover.Trigger>
        <Popover.Content align="end" class="max-w-[calc(100vw-1.5rem)]">
          {@render filters()}
        </Popover.Content>
      </Popover.Root>
    </div>
  {/snippet}

  <Tabs.Root
    bind:value={
      () => data.filters.status, (status) => void navigateWithParams({ status })
    }
    activationMode="manual"
    class="@container flex min-h-0 flex-1 flex-col gap-0"
  >
    <Tabs.List
      variant="line"
      aria-label="Deployment status"
      class="flex h-13! w-full shrink-0 justify-start border-b px-3 max-sm:h-auto! max-sm:flex-wrap"
    >
      {#each statuses as { value, label, icon: Icon, countClass } (value)}
        <Tabs.Trigger {value} class="px-3 max-sm:h-12">
          <Icon class="size-3.5" aria-hidden="true" />
          {label}
          <span
            class={cn(
              "items-center justify-center rounded-sm border px-1 font-mono text-xs tabular-nums not-sm:hidden",
              countClass,
            )}
          >
            {data.statusCounts[value]}
          </span>
        </Tabs.Trigger>
      {/each}
    </Tabs.List>

    <Tabs.Content
      value={data.filters.status}
      class="flex min-h-0 flex-col gap-3 overflow-hidden p-3"
    >
      {#if data.deployments.length === 0}
        <p class="py-10 text-center text-sm text-muted-foreground">
          No deployments found.
          {#if data.facets.services.length === 0}
            <a
              href="https://orvo.sh/docs/guides/track-a-deployment"
              target="_blank"
              rel="noreferrer"
              class="text-primary underline underline-offset-4"
              >Learn how to set up deployments</a
            >
          {/if}
        </p>
      {:else}
        <Card.Root
          class="min-h-0 gap-0 divide-y overflow-y-auto p-0 shadow-xs "
        >
          {#each data.deployments as dep (dep.id)}
            <a
              href={resolve(`/a/${page.params.app_id}/deployments/${dep.id}`)}
              class="flex shrink-0 items-center gap-3 p-3 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              {#if dep.author || dep.authorAvatarUrl}
                <DeploymentAuthor
                  author={dep.author}
                  avatarUrl={dep.authorAvatarUrl}
                  size="lg"
                  avatarOnly
                />
              {/if}
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <div
                  class="flex flex-wrap items-center gap-2 text-sm font-medium"
                >
                  <span class="max-w-full truncate" title={dep.version}
                    >{dep.version}</span
                  >
                  <DeploymentStatusBadge status={dep.status} />
                </div>
                <div
                  class="flex flex-wrap items-center gap-x-1 gap-y-1 text-[0.8rem] text-muted-foreground"
                >
                  {#if dep.author?.trim()}
                    <span class="font-medium text-secondary-foreground"
                      >{dep.author}</span
                    >
                    deployed
                  {:else}
                    Deployed
                  {/if}
                  <span class="font-medium text-secondary-foreground"
                    >{dep.service}</span
                  >
                  to
                  <span class="font-medium text-secondary-foreground"
                    >{dep.environment}</span
                  >
                  <time
                    datetime={new Date(dep.deployedAt).toISOString()}
                    title={formatAbsoluteTime(dep.deployedAt)}
                    class="font-medium text-secondary-foreground"
                    >{formatRelativeTime(dep.deployedAt)}</time
                  >.
                </div>
              </div>
            </a>
          {/each}
        </Card.Root>
      {/if}
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-2 px-1 text-[0.8rem] text-muted-foreground"
      >
        <div class="ml-auto flex items-center gap-1.5">
          <Button
            variant="outline"
            disabled={data.page <= 1}
            onclick={() => void navigateWithParams({ page: data.page - 1 })}
          >
            Prev
          </Button>
          <Button
            variant="outline"
            disabled={data.page >= data.totalPages}
            onclick={() => void navigateWithParams({ page: data.page + 1 })}
          >
            Next
          </Button>
        </div>
      </div>
    </Tabs.Content>
  </Tabs.Root>
</PageContainer>
