<script lang="ts">
  import { goto, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import type { TimeFilter } from "$lib/core/time-filter";
  import { SvelteURLSearchParams } from "svelte/reactivity";
  import { Button } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as Dialog from "@repo/components/ui/dialog";
  import * as Select from "@repo/components/ui/select";
  import * as Tabs from "@repo/components/ui/tabs";
  import {
    IconCheck,
    IconChevronLeft,
    IconChevronRight,
    IconCircleDashed,
    IconCode,
    IconGitCommit,
    IconHistory,
    IconList,
    IconRefresh,
    IconRocket,
    IconX,
  } from "@tabler/icons-svelte";
  import PageContainer from "../_components/page-container/page-container.svelte";
  import TimeRangePicker from "../_components/time-range-picker.svelte";
  import DeploymentAuthor from "./_components/deployment-author.svelte";
  import DeploymentSetupSnippets from "./_components/deployment-setup-snippets.svelte";
  import DeploymentStatusBadge from "./_components/deployment-status-badge.svelte";

  let { data } = $props();

  let setupOpen = $state(false);
  let refreshing = $state(false);
  let selectedTime = $derived<TimeFilter | undefined>(data.filters.time);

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
    const nextTime =
      "time" in updates ? updates.time : data.filters.time;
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

  const hasActiveFilters = $derived(
    !!data.filters.service ||
      !!data.filters.environment ||
      data.filters.status !== "all" ||
      !!data.filters.time,
  );

  const hasAnyDeployments = $derived(
    data.statusCounts.all > 0 || hasActiveFilters || data.facets.services.length > 0,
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
    if (refreshing) return;
    refreshing = true;
    try {
      await invalidateAll();
    } finally {
      refreshing = false;
    }
  };
</script>

<PageContainer
  title="Deployments"
  contentClass="min-h-0 p-0! gap-0 overflow-hidden"
>
  {#snippet actions()}
    <Button
      variant="outline"
      size="sm"
      onclick={() => {
        setupOpen = true;
      }}
    >
      <IconCode data-slot="button-icon" />
      Setup
    </Button>
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Refresh deployments"
      loading={refreshing}
      onclick={() => void refreshList()}
    >
      <IconRefresh data-slot="button-icon" />
    </Button>
  {/snippet}

  <Tabs.Root
    value={data.filters.status}
    onValueChange={(nextStatus) => {
      if (nextStatus) {
        void navigateWithParams({ status: nextStatus, page: 1 });
      }
    }}
    class="flex min-h-0 flex-1 flex-col gap-0"
  >
    <Tabs.List
      variant="line"
      class="flex h-13! w-full justify-start overflow-x-auto border-b px-3"
    >
      <Tabs.Trigger value="all" class="px-3">
        <IconList class="size-3.5 not-sm:hidden" />
        All
        <span
          class="items-center justify-center rounded-sm border border-primary/40 bg-primary/10 px-1 font-mono text-xs text-blue-800 tabular-nums not-sm:hidden dark:text-blue-300"
          >{data.statusCounts.all}</span
        >
      </Tabs.Trigger>
      <Tabs.Trigger value="success" class="px-3">
        <IconCheck class="size-3.5 not-sm:hidden" />
        Success
        <span
          class="items-center justify-center rounded-sm border border-emerald-600/40 bg-emerald-600/10 px-1 font-mono text-xs text-emerald-700 tabular-nums not-sm:hidden dark:text-emerald-300"
          >{data.statusCounts.success}</span
        >
      </Tabs.Trigger>
      <Tabs.Trigger value="failed" class="px-3">
        <IconX class="size-3.5 not-sm:hidden" />
        Failed
        <span
          class="items-center justify-center rounded-sm border border-destructive/40 bg-destructive/10 px-1 font-mono text-xs text-destructive tabular-nums not-sm:hidden"
          >{data.statusCounts.failed}</span
        >
      </Tabs.Trigger>
      <Tabs.Trigger value="in_progress" class="px-3">
        <IconCircleDashed class="size-3.5 not-sm:hidden" />
        In progress
        <span
          class="items-center justify-center rounded-sm border border-amber-500/40 bg-amber-500/10 px-1 font-mono text-xs text-amber-700 tabular-nums not-sm:hidden dark:text-amber-300"
          >{data.statusCounts.in_progress}</span
        >
      </Tabs.Trigger>
      <Tabs.Trigger value="rolled_back" class="px-3">
        <IconHistory class="size-3.5 not-sm:hidden" />
        Rolled back
        <span
          class="items-center justify-center rounded-sm border border-muted-foreground/30 bg-muted-foreground/8 px-1 font-mono text-xs text-muted-foreground tabular-nums not-sm:hidden"
          >{data.statusCounts.rolled_back}</span
        >
      </Tabs.Trigger>
    </Tabs.List>

    <div class="flex flex-wrap items-center gap-2 border-b px-3 py-2.5">
      <Select.Root
        type="single"
        value={data.filters.service || "__all__"}
        onValueChange={(value) => {
          void navigateWithParams({
            service: value === "__all__" ? "" : value,
            page: 1,
          });
        }}
      >
        <Select.Trigger size="sm" class="h-8 min-w-36 bg-background text-xs">
          {data.filters.service
            ? `Service: ${data.filters.service}`
            : "All services"}
        </Select.Trigger>
        <Select.Content>
          <Select.Item value="__all__" label="All services" />
          {#each data.facets.services as svc (svc)}
            <Select.Item value={svc} label={svc} />
          {/each}
        </Select.Content>
      </Select.Root>

      <Select.Root
        type="single"
        value={data.filters.environment || "__all__"}
        onValueChange={(value) => {
          void navigateWithParams({
            environment: value === "__all__" ? "" : value,
            page: 1,
          });
        }}
      >
        <Select.Trigger size="sm" class="h-8 min-w-36 bg-background text-xs">
          {data.filters.environment
            ? `Env: ${data.filters.environment}`
            : "All environments"}
        </Select.Trigger>
        <Select.Content>
          <Select.Item value="__all__" label="All environments" />
          {#each data.facets.environments as envName (envName)}
            <Select.Item value={envName} label={envName} />
          {/each}
        </Select.Content>
      </Select.Root>

      <TimeRangePicker
        bind:time={selectedTime}
        onApply={(nextTime) => {
          void navigateWithParams({ time: nextTime, page: 1 });
        }}
      />

      {#if hasActiveFilters}
        <Button
          variant="ghost"
          size="sm"
          class="h-8 text-xs text-muted-foreground"
          onclick={() => {
            void goto(resolve(`/a/${page.params.app_id}/deployments`), {
              keepFocus: true,
              noScroll: true,
            });
          }}
        >
          Clear filters
        </Button>
      {/if}
    </div>

    <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
      {#if !hasAnyDeployments}
        <div
          class="mx-auto mt-6 w-full max-w-2xl space-y-5 rounded-xl border bg-card p-6"
        >
          <div class="flex items-start gap-3">
            <div
              class="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/50"
            >
              <IconRocket class="size-4 text-primary" />
            </div>
            <div class="space-y-1">
              <h2 class="text-sm font-semibold">
                Track deployments in your pipeline
              </h2>
              <p class="text-sm text-muted-foreground">
                Send deployment events from GitHub Actions or any CI/CD tool to see release markers on charts, compare before/after performance, and give Scout change context.
              </p>
            </div>
          </div>

          <DeploymentSetupSnippets ingestBaseUrl={data.ingestBaseUrl} />
        </div>
      {:else if data.deployments.length === 0}
        <div
          class="flex flex-col items-center justify-center pt-[6%] text-center text-sm text-muted-foreground"
        >
          <p>No deployments match these filters.</p>
          {#if hasActiveFilters}
            <Button
              variant="link"
              size="sm"
              class="mt-1"
              onclick={() => {
                void goto(resolve(`/a/${page.params.app_id}/deployments`));
              }}
            >
              Reset filters
            </Button>
          {/if}
        </div>
      {:else}
        <Card.Root class="gap-0 divide-y overflow-hidden rounded-xl p-0">
          {#each data.deployments as dep (dep.id)}
            <a
              href={resolve(`/a/${page.params.app_id}/deployments/${dep.id}`)}
              class="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-semibold text-foreground">
                    {dep.version}
                  </span>
                  {#if dep.commitSha}
                    <span
                      class="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                    >
                      <IconGitCommit class="size-3" />
                      {dep.commitSha.slice(0, 7)}
                    </span>
                  {/if}
                  <span class="text-xs font-medium text-secondary-foreground">
                    {dep.service}
                  </span>
                  <span
                    class="rounded-md border px-1.5 py-0.5 text-[11px] text-muted-foreground"
                  >
                    {dep.environment}
                  </span>
                </div>
                {#if dep.commitMessage}
                  <p class="truncate text-xs text-muted-foreground">
                    {dep.commitMessage}
                  </p>
                {/if}
              </div>

              <div
                class="flex shrink-0 flex-wrap items-center gap-3 text-xs text-muted-foreground sm:gap-4"
              >
                {#if dep.author || dep.authorAvatarUrl}
                  <div class="max-w-36">
                    <DeploymentAuthor
                      author={dep.author}
                      avatarUrl={dep.authorAvatarUrl}
                      size="xs"
                    />
                  </div>
                {/if}
                <DeploymentStatusBadge status={dep.status} />
                <span
                  class="min-w-16 text-right tabular-nums"
                  title={formatAbsoluteTime(dep.deployedAt)}
                >
                  {formatRelativeTime(dep.deployedAt)}
                </span>
              </div>
            </a>
          {/each}
        </Card.Root>

        {#if data.total > 0}
          {@const startIndex = (data.page - 1) * data.pageSize + 1}
          {@const endIndex = Math.min(
            data.page * data.pageSize,
            data.total,
          )}
          <div
            class="flex flex-wrap items-center justify-between gap-2 px-1 py-1 text-xs text-muted-foreground"
          >
            <span class="tabular-nums">
              Showing {startIndex}–{endIndex} of {data.total}
            </span>
            <div class="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                class="h-7 px-2.5 text-xs"
                disabled={data.page <= 1}
                onclick={() => {
                  void navigateWithParams({ page: data.page - 1 });
                }}
              >
                <IconChevronLeft data-slot="button-icon" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                class="h-7 px-2.5 text-xs"
                disabled={data.page >= data.totalPages}
                onclick={() => {
                  void navigateWithParams({ page: data.page + 1 });
                }}
              >
                Next
                <IconChevronRight data-slot="button-icon" />
              </Button>
            </div>
          </div>
        {/if}
      {/if}
    </div>
  </Tabs.Root>
</PageContainer>

<Dialog.Root bind:open={setupOpen}>
  <Dialog.Content class="sm:max-w-2xl">
    <Dialog.Header>
      <Dialog.Title>Record deployments from CI/CD</Dialog.Title>
    </Dialog.Header>
    <DeploymentSetupSnippets ingestBaseUrl={data.ingestBaseUrl} />
  </Dialog.Content>
</Dialog.Root>
