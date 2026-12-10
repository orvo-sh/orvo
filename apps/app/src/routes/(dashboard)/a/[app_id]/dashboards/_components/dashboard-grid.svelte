<script lang="ts">
  import PanelTooltip from "./panel-tooltip.svelte";
  import { getDashboardPanelDataBatchQuery } from "$lib/api/dashboards.remote";
  import { createDashboardPanelLoader } from "$lib/dashboards/panel-loader";
  import {
    getPanelMeasureLabel,
    getPanelMinHeight,
  } from "$lib/dashboards/presentation";
  import { Button, buttonVariants } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as Tooltip from "@repo/components/ui/tooltip";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import {
    IconGripVertical,
    IconDots,
    IconPencil,
    IconCopy,
    IconTrash,
    IconArrowDownRight,
  } from "@tabler/icons-svelte";
  import {
    GRID_COLUMNS,
    GRID_ROW_HEIGHT,
    GRID_GAP,
    placePanel,
  } from "$lib/dashboards/grid";
  import type { DeploymentMarker } from "$lib/deployments/cluster-markers";
  import type { DashboardPanel } from "$lib/dashboards/schema";
  import { dashboardTimeRanges } from "$lib/dashboards/schema";
  import PanelContent from "./panel-content.svelte";
  let {
    panels,
    width = $bindable(0),
    editing,
    selectedId,
    timeRange,
    refresh,
    deploymentMarkers = [],
    appId = "",
    onselect,
    onclear,
    onchange,
    onduplicate,
    ondelete,
  }: {
    panels: DashboardPanel[];
    width?: number;
    editing: boolean;
    selectedId: string | null;
    timeRange: (typeof dashboardTimeRanges)[number];
    refresh: number;
    deploymentMarkers?: DeploymentMarker[];
    appId?: string;
    onselect: (id: string) => void;
    onclear: () => void;
    onchange: (panels: DashboardPanel[]) => void;
    onduplicate: (id: string) => void;
    ondelete: (id: string) => void;
  } = $props();
  const loadPanelData = createDashboardPanelLoader((panels) =>
    getDashboardPanelDataBatchQuery({ panels }).run(),
  );
  let interaction = $state<{
    id: string;
    mode: "move" | "resize";
    pointerId: number;
    startX: number;
    startY: number;
    columnPitch: number;
    original: DashboardPanel[];
  } | null>(null);
  let preview = $state<DashboardPanel[] | null>(null);
  let dragged = false;
  let announcement = $state("");
  const queryEndAt = $derived.by(() => {
    void refresh;
    void timeRange;
    return new Date().toISOString();
  });
  const displayed = $derived(
    (preview ?? panels).toSorted((a, b) => a.y - b.y || a.x - b.x),
  );
  const start = (event: PointerEvent, id: string, mode: "move" | "resize") => {
    if (!editing || width < 640 || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-panel-action]")) return;
    dragged = false;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    interaction = {
      id,
      mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      columnPitch: width / GRID_COLUMNS,
      original: structuredClone($state.snapshot(panels)),
    };
  };
  const move = (event: PointerEvent) => {
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    const panel = interaction.original.find((p) => p.id === interaction!.id)!;
    const dx = Math.round(
      (event.clientX - interaction.startX) / interaction.columnPitch,
    );
    const dy = Math.round(
      (event.clientY - interaction.startY) / (GRID_ROW_HEIGHT + GRID_GAP),
    );
    if (!dx && !dy) {
      preview = null;
      return;
    }
    preview = placePanel(
      interaction.original,
      panel.id,
      interaction.mode === "move"
        ? { ...panel, x: panel.x + dx, y: panel.y + dy }
        : {
            ...panel,
            w: Math.min(24 - panel.x, panel.w + dx),
            h: Math.max(getPanelMinHeight(panel.visualization), panel.h + dy),
          },
    );
  };
  const finish = (event: PointerEvent) => {
    if (!interaction || event.pointerId !== interaction.pointerId) return;
    dragged = preview !== null;
    if (preview) {
      onchange(preview);
      const panel = preview.find((item) => item.id === interaction?.id);
      if (panel)
        announcement = `${panel.title}: column ${panel.x + 1}, row ${panel.y + 1}, ${panel.w} columns wide, ${panel.h} rows tall.`;
    }
    interaction = null;
    preview = null;
  };
  const cancel = () => {
    interaction = null;
    preview = null;
  };
  const keyboard = (
    event: KeyboardEvent,
    panel: DashboardPanel,
    resize = false,
  ) => {
    if (event.key === "Escape") {
      cancel();
      return;
    }
    if (
      !editing ||
      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    )
      return;
    event.preventDefault();
    const dx =
      event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    const dy = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    onchange(
      placePanel(
        panels,
        panel.id,
        event.shiftKey || resize
          ? {
              ...panel,
              w: Math.min(24 - panel.x, panel.w + dx),
              h: Math.max(getPanelMinHeight(panel.visualization), panel.h + dy),
            }
          : { ...panel, x: panel.x + dx, y: panel.y + dy },
      ),
    );
  };
</script>

<svelte:window
  onpointermove={move}
  onpointerup={finish}
  onpointercancel={cancel}
  onkeydown={(event) => {
    if (event.key === "Escape") cancel();
  }}
/>
<div
  class="dashboard-canvas min-h-0 min-w-0 flex-1 overflow-auto p-3"
  role="presentation"
  class:editing
  style:--grid-row-pitch={`${GRID_ROW_HEIGHT + GRID_GAP}px`}
  onclick={(event) => {
    if (
      editing &&
      !(event.target as HTMLElement).closest(
        '[data-testid="dashboard-panel"], button',
      )
    )
      onclear();
  }}
  data-testid="dashboard-canvas"
>
  <p class="sr-only" role="status" aria-live="polite">{announcement}</p>
  <div
    bind:clientWidth={width}
    class="dashboard-grid relative isolate -m-[6px] grid content-start"
    data-testid="dashboard-grid"
    class:editing
    style:--grid-row-height={`${GRID_ROW_HEIGHT + GRID_GAP}px`}
    style:min-height={editing ? "max(100%, 480px)" : undefined}
  >
    {#each displayed as panel (panel.id)}
      <Card.Root
        data-testid="dashboard-panel"
        data-panel-id={panel.id}
        data-grid-x={panel.x}
        data-grid-y={panel.y}
        data-grid-w={panel.w}
        data-grid-h={panel.h}
        role="region"
        aria-label={panel.title}
        class={`dashboard-panel relative m-[6px] min-h-0 min-w-0 gap-0 overflow-visible py-0 focus-within:z-10 hover:z-10 ${editing && (selectedId === panel.id || interaction?.id === panel.id) ? "ring-2 ring-primary" : editing ? "cursor-pointer hover:ring-foreground/20" : ""}`}
        onclick={(event) => {
          if (
            editing &&
            !dragged &&
            !(event.target as HTMLElement).closest(
              "[data-panel-action], [data-panel-resize]",
            )
          )
            onselect(panel.id);
          dragged = false;
        }}
        style={`--panel-column: ${panel.x + 1}; --panel-row: ${panel.y + 1}; --panel-width: ${panel.w}; --panel-height: ${panel.h}; --panel-mobile-height: ${Math.max(panel.visualization === "stat" ? 120 : 240, panel.h * (GRID_ROW_HEIGHT + GRID_GAP) - GRID_GAP)}px;`}
      >
        <Card.Header
          class={`group/panel-header flex h-10 shrink-0 items-center gap-2 py-0 ${editing && width >= 640 ? "cursor-grab active:cursor-grabbing" : ""}`}
          onpointerdown={(event) => start(event, panel.id, "move")}
          data-testid="dashboard-panel-header"
        >
          <h2 class="min-w-0 flex-1">
            <Tooltip.Root>
              <Tooltip.Trigger
                class={`flex w-full min-w-0 flex-1 items-center overflow-hidden text-left outline-none focus-visible:ring-2 focus-visible:ring-ring ${editing && width >= 640 ? "cursor-grab active:cursor-grabbing" : ""}`}
                onkeydown={(event) => keyboard(event, panel)}
                aria-label={editing ? `Edit ${panel.title}` : panel.title}
              >
                {#if editing && width >= 640}
                  <span
                    class="-ml-5 flex w-5 shrink-0 -translate-x-1 items-center text-muted-foreground opacity-0 transition-[margin,transform,opacity] duration-150 group-focus-within/panel-header:ml-0 group-focus-within/panel-header:translate-x-0 group-focus-within/panel-header:opacity-100 group-hover/panel-header:ml-0 group-hover/panel-header:translate-x-0 group-hover/panel-header:opacity-100 motion-reduce:transition-none"
                    data-testid="panel-drag-indicator"
                    aria-hidden="true"><IconGripVertical class="size-4" /></span
                  >
                {/if}
                <span
                  class={`min-w-0 truncate text-sm leading-snug font-medium ${panel.visualization === "stat" ? "text-muted-foreground" : "text-foreground"}`}
                >
                  {panel.title}
                </span>
              </Tooltip.Trigger>
              <PanelTooltip class="max-w-xs"
                ><span
                  >{panel.title} · {panel.source === "heartbeats"
                    ? "Current monitor status"
                    : panel.source === "incidents"
                      ? "Incident openings in the selected time range"
                      : getPanelMeasureLabel(panel)}{panel.service
                    ? ` · ${panel.service}`
                    : ""}{panel.environment
                    ? ` · ${panel.environment}`
                    : ""}</span
                ></PanelTooltip
              >
            </Tooltip.Root>
          </h2>
          {#if editing}<DropdownMenu.Root
              ><DropdownMenu.Trigger
                class={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                data-panel-action
                aria-label={`Actions for panel ${panel.title}`}
                ><IconDots /></DropdownMenu.Trigger
              ><DropdownMenu.Content
                align="end"
                class="w-max min-w-44 whitespace-nowrap"
                ><DropdownMenu.Item onSelect={() => onselect(panel.id)}
                  ><IconPencil />Edit panel</DropdownMenu.Item
                ><DropdownMenu.Item onSelect={() => onduplicate(panel.id)}
                  ><IconCopy />Duplicate</DropdownMenu.Item
                ><DropdownMenu.Separator /><DropdownMenu.Item
                  variant="destructive"
                  onSelect={() => ondelete(panel.id)}
                  ><IconTrash />Remove panel</DropdownMenu.Item
                ></DropdownMenu.Content
              ></DropdownMenu.Root
            >{/if}
        </Card.Header>
        <div
          class="min-h-0 min-w-0 flex-1"
          class:pt-2={panel.visualization !== "stat"}
        >
          <PanelContent
            {loadPanelData}
            {panel}
            {timeRange}
            {refresh}
            endAt={queryEndAt}
            {editing}
            {deploymentMarkers}
            {appId}
          />
        </div>
        {#if editing && width >= 640}<Button
            variant="ghost"
            size="icon-xs"
            class="absolute right-0 bottom-0 cursor-se-resize touch-none rounded-none text-muted-foreground"
            data-panel-resize
            aria-label={`Resize ${panel.title}`}
            onpointerdown={(event) => start(event, panel.id, "resize")}
            onkeydown={(event) => keyboard(event, panel, true)}
            ><IconArrowDownRight class="size-3" /></Button
          >{/if}
      </Card.Root>
    {/each}
    {#if interaction && preview}{@const active = preview.find(
        (p) => p.id === interaction!.id,
      )!}
      <div
        class="pointer-events-none absolute right-3 bottom-3 rounded-md bg-foreground px-2 py-1 text-xs text-background"
        role="status"
      >
        {active.w} columns × {active.h} rows
      </div>{/if}
  </div>
</div>

<style>
  .dashboard-canvas {
    container: dashboard / inline-size;
  }

  .dashboard-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: auto;
  }

  .dashboard-grid :global(.dashboard-panel) {
    height: var(--panel-mobile-height);
  }

  @container dashboard (min-width: 640px) {
    .dashboard-grid {
      grid-template-columns: repeat(24, minmax(0, 1fr));
      grid-auto-rows: var(--grid-row-height);
    }

    .dashboard-grid :global(.dashboard-panel) {
      height: auto;
      grid-column: var(--panel-column) / span var(--panel-width);
      grid-row: var(--panel-row) / span var(--panel-height);
    }
  }

  .dashboard-grid.editing::before {
    content: "";
    position: absolute;
    inset: -6px;
    z-index: -1;
    pointer-events: none;
    background-image:
      linear-gradient(to right, var(--border) 1px, transparent 1px),
      linear-gradient(to bottom, var(--border) 1px, transparent 1px);
    /* Use the same fractional tracks as CSS Grid. Center the 1px strokes
       on track boundaries, with 6px between each boundary and its card. */
    background-size: calc((100% - 12px) / 24) var(--grid-row-height);
    background-position: 5.5px 5.5px;
  }

  .dashboard-grid :global([data-testid="dashboard-panel-header"]) {
    touch-action: pan-y;
  }

  @media (min-width: 768px) {
    .dashboard-grid.editing :global([data-testid="dashboard-panel-header"]) {
      touch-action: none;
    }
  }
</style>
