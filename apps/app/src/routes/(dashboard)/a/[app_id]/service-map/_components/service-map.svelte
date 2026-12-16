<script lang="ts">
  import type { ElkNode } from "elkjs/lib/elk-api";
  import { Button } from "@repo/components/ui/button";
  import ServiceIcon from "./service-icon.svelte";
  import * as Command from "@repo/components/ui/command";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import * as Select from "@repo/components/ui/select";
  import { Skeleton } from "@repo/components/ui/skeleton";
  import {
    IconDots,
    IconExternalLink,
    IconRefresh,
    IconSearch,
    IconTopologyStar,
  } from "@tabler/icons-svelte";
  import type { TimeFilter } from "$lib/core/time-filter";
  import PageContainer from "../../_components/page-container/page-container.svelte";
  import TimeRangePicker from "../../_components/time-range-picker.svelte";
  import MapViewport from "./map-viewport.svelte";
  import ServiceInspector from "./service-inspector.svelte";
  import type { ServiceGraph, ServiceMapLayout } from "../types";
  import { getVisibleEdges } from "../visible-edges";

  let {
    graph,
    time,
    loading = false,
    onTimeChange,
    onRefresh,
  }: {
    graph: ServiceGraph;
    time: TimeFilter;
    loading?: boolean;
    onTimeChange: (time: TimeFilter) => void;
    onRefresh: () => void;
  } = $props();
  let findOpen = $state(false);
  const timeOptions = [
    { label: "30m", value: "last_30_minutes" },
    { label: "1h", value: "last_hour" },
    { label: "4h", value: "last_4_hours" },
    { label: "24h", value: "last_24_hours" },
    { label: "7d", value: "last_7_days" },
  ] as const;
  let showExternals = $state(true);
  let inspectedId = $state<string | null>(null);
  let layout = $state<ServiceMapLayout>({
    positions: {},
    connections: {},
    width: 1,
    height: 1,
  });
  let inspectorOpen = $state(false);
  const inspectedService = $derived(
    graph.nodes.find((node) => node.id === inspectedId),
  );
  const inspect = (id: string) => {
    inspectedId = id;
    inspectorOpen = true;
  };
  let positionedTopology = $state("");
  let layoutError = $state(false);
  let layoutAttempt = $state(0);
  const visibleServices = $derived(
    graph.nodes.filter((node) => showExternals || node.kind === "service"),
  );
  const visibleIds = $derived(new Set(visibleServices.map((node) => node.id)));
  const visibleEdges = $derived(getVisibleEdges(graph.edges, visibleIds));
  const topology = $derived(
    JSON.stringify({
      nodes: visibleServices.map((node) => node.id).sort(),
      edges: visibleEdges
        .map((edge) => ({ source: edge.source, target: edge.target }))
        .sort((a, b) =>
          `${a.source}:${a.target}`.localeCompare(`${b.source}:${b.target}`),
        ),
    }),
  );
  const emphasized = $derived.by(() => {
    if (!inspectedId) return visibleIds;
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- rebuilt by $derived, never mutated afterwards
    const ids = new Set([inspectedId]);
    for (const edge of visibleEdges) {
      if (edge.source === inspectedId || edge.target === inspectedId) {
        ids.add(edge.source);
        ids.add(edge.target);
      }
    }
    return ids;
  });

  $effect(() => {
    const shape: {
      nodes: string[];
      edges: { source: string; target: string }[];
    } = JSON.parse(topology);
    const current = topology;
    void layoutAttempt;
    let canceled = false;
    layoutError = false;
    void (async () => {
      try {
        const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
        const result = await new ELK().layout<ElkNode>({
          id: "services",
          layoutOptions: {
            "elk.algorithm": "layered",
            "elk.direction": "RIGHT",
            "elk.edgeRouting": "ORTHOGONAL",
            "elk.spacing.nodeNode": "56",
            "elk.layered.spacing.nodeNodeBetweenLayers": "100",
            "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
            "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
          },
          children: shape.nodes.map((id) => ({ id, width: 212, height: 104 })),
          edges: shape.edges.map((edge, index) => ({
            id: `edge-${index}`,
            sources: [edge.source],
            targets: [edge.target],
          })),
        });
        if (canceled) return;
        layout = {
          positions: Object.fromEntries(
            (result.children ?? []).map((node) => [
              node.id,
              { x: node.x ?? 0, y: node.y ?? 0 },
            ]),
          ),
          connections: Object.fromEntries(
            (result.edges ?? []).map((edge, index) => {
              const section = edge.sections?.[0];
              const connection = shape.edges[index]!;
              return [
                JSON.stringify([connection.source, connection.target]),
                section
                  ? [
                      section.startPoint,
                      ...(section.bendPoints ?? []),
                      section.endPoint,
                    ]
                  : [],
              ];
            }),
          ),
          width: result.width ?? 1,
          height: result.height ?? 1,
        };
        positionedTopology = current;
      } catch {
        if (!canceled) layoutError = true;
      }
    })();
    return () => {
      canceled = true;
    };
  });
  $effect(() => {
    if (inspectedId && (!visibleIds.has(inspectedId) || !inspectorOpen)) {
      inspectedId = null;
      inspectorOpen = false;
    }
  });
</script>

<svelte:window
  onkeydown={(event) => {
    if (
      event.key === "Escape" &&
      event.target instanceof Element &&
      event.target.closest('[data-testid="service-inspector"]')
    )
      inspectorOpen = false;
  }}
/>

<PageContainer
  title="Service map"
  contentClass="overflow-hidden"
  bind:asideOpen={inspectorOpen}
  asideTitle={inspectedService?.name ?? "Service details"}
>
  {#snippet aside()}
    {#if inspectedService}<ServiceInspector
        service={inspectedService}
        {graph}
        onselect={inspect}
      />{/if}
  {/snippet}
  {#snippet actions()}
    <Button
      variant="ghost"
      size="icon"
      aria-label="Find service"
      title="Find service"
      disabled={!graph.nodes.length}
      onclick={() => (findOpen = true)}
      ><IconSearch data-slot="button-icon" /></Button
    >
    {#if time.kind === "range"}
      <TimeRangePicker {time} onApply={onTimeChange} />
    {:else}
      <Select.Root
        type="single"
        value={time.preset}
        onValueChange={(value) => {
          if (value)
            onTimeChange({
              kind: "preset",
              preset: value as typeof time.preset,
            });
        }}
      >
        <Select.Trigger
          aria-label="Time range"
          class="w-auto min-w-18 bg-background @min-[56rem]/page-header:hidden"
          >Last {timeOptions.find((option) => option.value === time.preset)
            ?.label ?? time.preset.replaceAll("_", " ")}</Select.Trigger
        >
        <Select.Content>
          {#each timeOptions as option (option.value)}<Select.Item value={option.value}
              >Last {option.label}</Select.Item
            >{/each}
        </Select.Content>
      </Select.Root>
      <div
        class="hidden gap-1 rounded-lg border bg-secondary p-0.75 @min-[56rem]/page-header:flex"
        role="group"
        aria-label="Time range"
      >
        {#each timeOptions as option (option.value)}
          <Button
            class="h-6"
            variant={time.preset === option.value ? "default" : "ghost"}
            size="sm"
            aria-pressed={time.preset === option.value}
            onclick={() =>
              onTimeChange({ kind: "preset", preset: option.value })}
            >{option.label}</Button
          >
        {/each}
      </div>
    {/if}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}<Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label="More service map actions"
            {loading}><IconDots data-slot="button-icon" /></Button
          >{/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="end"
        class="w-max min-w-48 whitespace-nowrap"
      >
        {#if graph.nodes.some((node) => node.kind !== "service")}
          <DropdownMenu.CheckboxItem bind:checked={showExternals}
            ><IconExternalLink />Show external dependencies</DropdownMenu.CheckboxItem
          >
          <DropdownMenu.Separator />
        {/if}
        <DropdownMenu.Item disabled={loading} onSelect={onRefresh}
          ><IconRefresh />Refresh data</DropdownMenu.Item
        >
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/snippet}
  <div
    class="service-map relative min-h-80 flex-1"
    aria-label="Service dependency map"
    aria-busy={loading || positionedTopology !== topology}
    data-testid="service-map-canvas"
  >
    {#if graph.truncated}<p
        role="status"
        class="absolute top-3 left-3 z-10 max-w-72 rounded-md bg-background/95 px-2 py-1 text-xs text-muted-foreground"
      >
        Showing the busiest services and connections. Narrow the time range to
        see more.
      </p>{/if}
    {#if !graph.nodes.length}
      <div
        class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center"
      >
        <IconTopologyStar class="size-7 text-muted-foreground" />
        <div>
          <h2 class="text-sm font-medium">No services in this time range</h2>
          <p class="mt-1 max-w-80 text-sm text-muted-foreground">
            Choose a wider range, or send traces to see your services and their
            dependencies.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onclick={() =>
            onTimeChange({ kind: "preset", preset: "last_24_hours" })}
          >Last 24 hours</Button
        >
      </div>
    {:else if layoutError}
      <div
        class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <p class="text-sm">Couldn't arrange the service map.</p>
        <Button variant="outline" size="sm" onclick={() => layoutAttempt++}
          >Try again</Button
        >
      </div>
    {:else if positionedTopology !== topology}
      <div
        class="flex h-full items-center justify-center gap-12"
        role="status"
        aria-label="Arranging services"
      >
        <Skeleton class="h-26 w-40" /><Skeleton
          class="hidden h-26 w-40 sm:block"
        /><Skeleton class="hidden h-26 w-40 lg:block" />
      </div>
    {:else}
      {#key positionedTopology}
        <MapViewport
          nodes={visibleServices}
          edges={visibleEdges}
          {layout}
          {emphasized}
          selectedId={inspectedId}
          onselect={inspect}
          onclear={() => (inspectorOpen = false)}
        />
      {/key}
    {/if}
  </div>
</PageContainer>

<Command.Dialog
  bind:open={findOpen}
  title="Find service"
  description="Find a service or external dependency in the current map."
>
  <Command.Input placeholder="Find service" aria-label="Find service" />
  <Command.List class="h-72">
    <Command.Empty>No matching services.</Command.Empty>
    <Command.Group>
      {#each visibleServices as service (service.id)}
        <Command.Item
          value={service.name}
          onSelect={() => {
            findOpen = false;
            inspect(service.id);
          }}
        >
          <ServiceIcon {service} />
          <span class="truncate">{service.name}</span>
          {#if service.kind !== "service"}<span
              class="ml-auto text-xs text-muted-foreground">External</span
            >{/if}
        </Command.Item>
      {/each}
    </Command.Group>
  </Command.List>
</Command.Dialog>
