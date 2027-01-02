<script lang="ts">
  import { goto, invalidate } from "$app/navigation";
  import { timePresetLabels } from "$lib/core/time-filter";
  import { createDashboardCommand } from "$lib/api/dashboards.remote";
  import { toast } from "@repo/components/ui/sonner";
  import { page } from "$app/state";
  import { onMount, untrack } from "svelte";
  import { resolve } from "$app/paths";
  import * as Chat from "$lib/chat";
  import ChatComposer from "$lib/chat/chat-composer.svelte";
  import { useDeploymentMarkers } from "$lib/preferences/deployment-markers";
  import { Button } from "@repo/components/ui/button";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import * as Select from "@repo/components/ui/select";
  import { formatNumber } from "@repo/utils";
  import {
    IconAlertTriangle,
    IconChevronRight,
    IconHistory,
    IconReload,
    IconDots,
    IconRocket,
    IconMessageCircle,
    IconLayoutGrid,
  } from "@tabler/icons-svelte";
  import PageContainer from "../_components/page-container/page-container.svelte";
  import ChartCard from "./_components/chart-card.svelte";
  import { getHomeGreeting } from "./home-greeting";
  import { getHomeSuggestions } from "./home-suggestions";
  import { OnboardingBanner } from "./_components/onboarding-banner";

  const { data } = $props();
  let refreshing = $state(false);
  let creating = $state(false);
  const updateTime = async (preset: string) => {
    const url = new URL(page.url);
    url.searchParams.set("preset", preset);
    // Same-route query update.
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    await goto(url, { keepFocus: true, noScroll: true });
  };
  const refresh = async () => {
    if (refreshing) return;
    refreshing = true;
    try {
      await invalidate(`app:home:${page.params.app_id}`);
    } catch {
      toast.error("Could not refresh health. Try again.");
    } finally {
      refreshing = false;
    }
  };
  const createDashboard = async () => {
    if (creating) return;
    creating = true;
    try {
      const result = await createDashboardCommand({
        name: "Untitled dashboard",
        description: "",
        panels: [],
        timeRange: "last_24_hours",
        isDraft: true,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      await goto(
        resolve(`/a/${page.params.app_id}/dashboards/${result.data.id}?edit=1`),
        { invalidateAll: true },
      );
    } catch {
      toast.error("Could not create a dashboard. Try again.");
    } finally {
      creating = false;
    }
  };
  const chat = Chat.useChatState();
  onMount(() => chat.newChat(null));
  const showDeploys = useDeploymentMarkers();
  const markers = $derived($showDeploys ? data.deploymentMarkers : []);
  const incidents = $derived(data.incidents);
  // Seeded once per visit, so refreshing the data doesn't change the greeting.
  const greetingSeed = untrack(() => data.loadedAt.getTime());
  const greeting = $derived(
    getHomeGreeting(greetingSeed, incidents.length > 0),
  );
  const latency = (ms: number) =>
    ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
  // No trend without an earlier period to compare against. Higher is worse.
  const trend = (current: number, baseline: number) =>
    baseline > 0
      ? { change: ((current - baseline) / baseline) * 100, reverse: true }
      : undefined;
  const charts = $derived([
    {
      title: "Error rate",
      color: "var(--color-destructive)",
      data: data.traceMetrics.buckets.map((bucket) => ({
        timestamp: new Date(bucket.startAtUtc),
        value: bucket.errorRate * 100,
      })),
      summaryValue: data.traceMetrics.summary.errorRate * 100,
      trend: trend(
        data.traceMetrics.summary.errorRate,
        data.traceMetrics.baselineSummary.errorRate,
      ),
      valueFormatter: (value: number) => `${value.toFixed(2)}%`,
      yFormat: (value: number) => `${Number(value.toFixed(2))}%`,
    },
    {
      title: "p95 latency",
      color: "var(--color-primary)",
      data: data.traceMetrics.buckets.map((bucket) => ({
        timestamp: new Date(bucket.startAtUtc),
        value: bucket.p95LatencyMs,
      })),
      summaryValue: data.traceMetrics.summary.p95LatencyMs,
      trend: trend(
        data.traceMetrics.summary.p95LatencyMs,
        data.traceMetrics.baselineSummary.p95LatencyMs,
      ),
      valueFormatter: latency,
      yFormat: latency,
    },
  ]);
  const suggestions = $derived(
    getHomeSuggestions({
      now: data.loadedAt,
      incidents,
      deployments: data.deploymentMarkers,
      metrics: data.traceMetrics,
      services: data.services,
    }).map((prompt) => ({ label: prompt, prompt })),
  );

  const incidentAge = (incident: (typeof incidents)[number]) => {
    const minutes = Math.max(
      0,
      Math.floor(
        (data.loadedAt.getTime() - incident.openedAt.getTime()) / 60_000,
      ),
    );
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    return hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
  };
  const describeIncident = (incident: (typeof incidents)[number]) => {
    const value =
      incident.lastObservedValue === null
        ? null
        : incident.metricName === "$request.error_rate"
          ? `Error rate ${incident.lastObservedValue}%`
          : `${incident.metricName ?? "Value"} ${formatNumber(incident.lastObservedValue)}`;
    return [value, `open for ${incidentAge(incident)}`]
      .filter(Boolean)
      .join(" · ")
      .replace(/^o/, "O");
  };
  const send = async (text: string, files: File[]) => {
    chat.newChat(null);
    try {
      return await chat.send(text, files);
    } catch {
      chat.error = "Failed to start a conversation. Try again.";
      return false;
    }
  };
</script>

{#snippet row(title: string, prefix: string | null, tooltip = title)}
  <span class="flex min-w-0 flex-1 items-center gap-1.5" title={tooltip}>
    {#if prefix}
      <span class="max-w-[40%] shrink-0 truncate text-muted-foreground"
        >{prefix}</span
      >
      <span class="text-muted-foreground" aria-hidden="true">/</span>
    {/if}
    <span class="min-w-0 truncate font-medium">{title}</span>
  </span>
  <IconChevronRight
    class="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
    aria-hidden="true"
  />
{/snippet}

{#snippet count(value: number)}
  <span
    class="rounded-full bg-muted px-2 font-medium text-muted-foreground tabular-nums"
    >{value}</span
  >
{/snippet}

{#snippet menuTrigger(label: string)}
  <DropdownMenu.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon-sm"
        class="ml-auto text-muted-foreground"
        aria-label={label}><IconDots data-slot="button-icon" /></Button
      >
    {/snippet}
  </DropdownMenu.Trigger>
{/snippet}

<PageContainer
  title="Home"
  contentClass="p-3"
  asideTitle="Conversations"
  asideHeader="mobile"
  bind:asideOpen={chat.conversationsOpen}
>
  {#snippet actions()}
    {#if page.data.capabilities.scout}
      <Button
        variant="ghost"
        size="icon-sm"
        class={chat.conversationsOpen
          ? "border-muted bg-muted text-foreground dark:bg-muted/50"
          : ""}
        aria-label="Conversations"
        aria-pressed={chat.conversationsOpen}
        onclick={() => (chat.conversationsOpen = !chat.conversationsOpen)}
      >
        <IconHistory data-slot="button-icon" />
      </Button>{/if}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon-sm"
            aria-label="More home actions"
            ><IconDots data-slot="button-icon" /></Button
          >
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.CheckboxItem bind:checked={$showDeploys}
          ><IconRocket />Deployment markers</DropdownMenu.CheckboxItem
        >
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/snippet}
  {#snippet aside()}<Chat.History mode="page" />{/snippet}
  <div
    class="mx-auto flex w-full max-w-4xl flex-col pt-6 pb-10 md:pt-12"
    data-testid="app-home"
  >
    <h2 class="mb-4 text-lg font-medium tracking-tight text-foreground">
      {greeting}
    </h2>
    {#if page.data.capabilities.scout}
      <ChatComposer
        status="ready"
        onSend={send}
        onStop={() => {}}
        inline
        suggestions={data.hasReceivedFirstSignal ? suggestions : []}
      />
      {#if chat.error}<p role="alert" class="mt-2 text-sm text-destructive">
          {chat.error}
        </p>{/if}{/if}

    {#if !data.hasReceivedFirstSignal}
      <div class="mt-10">
        <OnboardingBanner
          ingestEndpoint={data.deployment.ingestBaseUrl}
          ingestionKey={data.ingestionKey ?? ""}
          selfHosted={data.deployment.selfHosted}
        />
      </div>
    {/if}
    <div
      class={[
        "mt-8 grid min-w-0 grid-cols-1 gap-x-10 gap-y-8 text-sm",
        page.data.capabilities.scout ? "lg:grid-cols-3" : "lg:grid-cols-2",
      ]}
    >
      <section class="min-w-0" aria-label="Open incidents">
        <div class="flex h-8 items-center gap-2 text-muted-foreground">
          <h2 class="font-medium">Open incidents</h2>
          {#if incidents.length}{@render count(incidents.length)}{/if}
          <DropdownMenu.Root>
            {@render menuTrigger("Incident actions")}
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item
                onSelect={() =>
                  goto(resolve(`/a/${page.params.app_id}/incidents`))}
                >View all incidents</DropdownMenu.Item
              >
              <DropdownMenu.Item
                onSelect={() =>
                  goto(resolve(`/a/${page.params.app_id}/alerts`))}
                >Manage alerts</DropdownMenu.Item
              >
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </div>
        <div class="mt-1 divide-y divide-border">
          {#each incidents.slice(0, 3) as incident (incident.id)}
            <a
              href={resolve("/(dashboard)/a/[app_id]/incidents/[incident_id]", {
                app_id: page.params.app_id!,
                incident_id: incident.id,
              })}
              class="group flex min-h-13 items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <IconAlertTriangle
                class="size-4 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
              {@render row(
                incident.title,
                incidentAge(incident),
                `${incident.title} · ${describeIncident(incident)}`,
              )}
            </a>
          {:else}
            <p class="flex min-h-13 items-center gap-3 text-muted-foreground">
              No open incidents
            </p>
          {/each}
        </div>
      </section>
      <section class="min-w-0" aria-label="Dashboards">
        <div class="flex h-8 items-center gap-2 text-muted-foreground">
          <h2 class="font-medium">Dashboards</h2>
          {#if data.dashboards.length}{@render count(
              data.dashboards.length,
            )}{/if}
          <DropdownMenu.Root>
            {@render menuTrigger("Dashboard actions")}
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item
                onSelect={() =>
                  goto(resolve(`/a/${page.params.app_id}/dashboards`))}
                >View all dashboards</DropdownMenu.Item
              >
              <DropdownMenu.Item disabled={creating} onSelect={createDashboard}
                >New dashboard</DropdownMenu.Item
              >
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </div>
        <div class="mt-1 divide-y divide-border">
          {#each data.dashboards.slice(0, 3) as dashboard (dashboard.id)}
            <a
              href={resolve(
                `/a/${page.params.app_id}/dashboards/${dashboard.id}`,
              )}
              class="group flex min-h-13 items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <IconLayoutGrid
                class="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              {@render row(dashboard.name, null)}
            </a>
          {:else}<p
              class="flex min-h-13 items-center gap-3 text-muted-foreground"
            >
              No dashboards yet
            </p>{/each}
        </div>
      </section>
      {#if page.data.capabilities.scout}
        <section class="min-w-0" aria-label="Recent conversations">
          <div class="flex h-8 items-center gap-2 text-muted-foreground">
            <h2 class="font-medium">Recent conversations</h2>
            <DropdownMenu.Root>
              {@render menuTrigger("Conversation actions")}
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item
                  onSelect={() => (chat.conversationsOpen = true)}
                  >View all conversations</DropdownMenu.Item
                >
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
          <div class="mt-1 divide-y divide-border">
            {#if chat.historyLoading && !chat.threads.length}
              <p
                class="flex min-h-13 items-center gap-3 text-muted-foreground"
                role="status"
              >
                Loading conversations…
              </p>
            {:else if chat.historyError}
              <div
                class="flex min-h-13 items-center gap-3 text-muted-foreground"
              >
                <p>{chat.historyError}</p>
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => chat.loadHistory()}>Retry</Button
                >
              </div>
            {:else}
              {#each chat.threads.slice(0, 3) as conversation (conversation.id)}
                <a
                  href={resolve("/(dashboard)/a/[app_id]/chat/[chat_id]", {
                    app_id: page.params.app_id!,
                    chat_id: conversation.id,
                  })}
                  class="group flex min-h-13 items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <IconMessageCircle
                    class="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {@render row(
                    conversation.title,
                    conversation.contexts[0]?.label ??
                      new Date(conversation.updatedAt).toLocaleDateString(
                        undefined,
                        { month: "short", day: "numeric" },
                      ),
                  )}
                </a>
              {:else}<p
                  class="flex min-h-13 items-center gap-3 text-muted-foreground"
                >
                  No conversations yet
                </p>{/each}
            {/if}
          </div>
        </section>{/if}
    </div>
    {#if data.hasReceivedFirstSignal}
      <section class="mt-10" aria-label="Health">
        <div
          class="flex min-h-10 flex-wrap items-center justify-between gap-2 pb-2"
        >
          <h2 class="text-sm font-medium">Health</h2>
          <div class="flex items-center gap-2">
            <Select.Root
              type="single"
              value={data.time.preset}
              onValueChange={(preset) => void updateTime(preset)}
            >
              <Select.Trigger size="sm" aria-label="Time range"
                >{timePresetLabels[data.time.preset].full}</Select.Trigger
              >
              <Select.Content align="end">
                {#each Object.entries(timePresetLabels) as [preset, label] (preset)}
                  <Select.Item value={preset} label={label.full} />
                {/each}
              </Select.Content>
            </Select.Root>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Refresh health"
              loading={refreshing}
              onclick={refresh}><IconReload data-slot="button-icon" /></Button
            >
          </div>
        </div>
        {#if data.traceMetrics.summary.total > 0}
          <div class="grid gap-3 lg:grid-cols-2">
            {#each charts as chart (chart.title)}
              <ChartCard
                {...chart}
                yDomain={[0, null]}
                {markers}
                appId={page.params.app_id!}
                loading={refreshing}
              />
            {/each}
          </div>
        {:else}<p class="border-t py-3 text-sm text-muted-foreground">
            No traces in this time range
          </p>{/if}
      </section>
    {/if}
  </div>
</PageContainer>
