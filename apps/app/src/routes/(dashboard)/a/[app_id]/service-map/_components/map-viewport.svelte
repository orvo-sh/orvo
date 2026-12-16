<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { select } from "d3-selection";
  import { zoom, zoomIdentity, zoomTransform, type D3ZoomEvent } from "d3-zoom";
  import { Button } from "@repo/components/ui/button";
  import { IconFocusCentered, IconMinus, IconPlus } from "@tabler/icons-svelte";
  import ServiceNode from "./service-node.svelte";
  import type { ServiceGraph, ServiceMapLayout } from "../types";

  let {
    nodes,
    edges,
    layout,
    emphasized,
    selectedId,
    onselect,
    onclear,
  }: {
    nodes: ServiceGraph["nodes"];
    edges: ServiceGraph["edges"];
    layout: ServiceMapLayout;
    emphasized: Set<string>;
    selectedId: string | null;
    onselect: (id: string) => void;
    onclear: () => void;
  } = $props();
  const instanceId = $props.id();
  const number = new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  let canvas: HTMLDivElement;
  let layer: HTMLDivElement;
  let viewport = $state({ x: 0, y: 0, k: 1 });
  let width = $state(0);
  let height = $state(0);
  let dragging = $state(false);
  let controls = $state<{
    fit: () => void;
    scale: (factor: number) => void;
    pan: (x: number, y: number) => void;
    focus: (id: string) => void;
  }>();

  // ELK supplies the routing; round its corners without re-inventing graph layout.
  const connections = $derived(
    edges.map((edge) => {
      const points =
        layout.connections[JSON.stringify([edge.source, edge.target])] ?? [];
      let path = points.length ? `M ${points[0]!.x} ${points[0]!.y}` : "";
      for (let i = 1; i < points.length - 1; i++) {
        const previous = points[i - 1]!;
        const point = points[i]!;
        const next = points[i + 1]!;
        const before = Math.hypot(point.x - previous.x, point.y - previous.y);
        const after = Math.hypot(next.x - point.x, next.y - point.y);
        const radius = Math.min(16, before / 2, after / 2);
        if (!before || !after) continue;
        path += ` L ${point.x - ((point.x - previous.x) * radius) / before} ${point.y - ((point.y - previous.y) * radius) / before}`;
        path += ` Q ${point.x} ${point.y} ${point.x + ((next.x - point.x) * radius) / after} ${point.y + ((next.y - point.y) * radius) / after}`;
      }
      const last = points.at(-1);
      if (last) path += ` L ${last.x} ${last.y}`;
      // Put the count on the longest horizontal run, clear of turns and arrowheads.
      const segments = points.slice(1).map((point, index) => ({
        x: (point.x + points[index]!.x) / 2,
        y: (point.y + points[index]!.y) / 2,
        length:
          point.y === points[index]!.y
            ? Math.abs(point.x - points[index]!.x)
            : 0,
      }));
      const label = segments.toSorted((a, b) => b.length - a.length)[0];
      return {
        ...edge,
        path,
        label,
        dimmed: !emphasized.has(edge.source) || !emphasized.has(edge.target),
      };
    }),
  );

  onMount(() => {
    const selection = select(canvas);
    let frame = 0;
    const paint = (event: D3ZoomEvent<HTMLDivElement, unknown>) => {
      const { x, y, k } = event.transform;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Only one composited layer moves. Nodes and edge geometry stay untouched.
        layer.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${k})`;
        viewport = { x, y, k };
      });
    };
    const behavior = zoom<HTMLDivElement, unknown>()
      .extent(() => [
        [0, 0],
        [width, height],
      ])
      .scaleExtent([0.15, 1.75])
      .clickDistance(4)
      .duration(0)
      .filter(
        (event: MouseEvent | WheelEvent) =>
          event.type === "wheel" ||
          (!event.button &&
            !(event.target as Element).closest("button,a,input")),
      )
      .on("start", (event) => {
        dragging =
          event.sourceEvent?.type === "mousedown" ||
          event.sourceEvent?.type === "touchstart";
      })
      .on("zoom", paint)
      .on("end", () => {
        dragging = false;
      });
    selection.call(behavior);
    const set = (x: number, y: number, k: number) =>
      selection.call(behavior.transform, zoomIdentity.translate(x, y).scale(k));
    const fit = () => {
      if (!width || !height) return;
      const padding = width < 640 ? 24 : 48;
      const k = Math.max(
        0.15,
        Math.min(
          1,
          (width - padding * 2) / layout.width,
          (height - padding * 2) / layout.height,
        ),
      );
      set((width - layout.width * k) / 2, (height - layout.height * k) / 2, k);
    };
    controls = {
      fit,
      scale: (factor) => selection.call(behavior.scaleBy, factor),
      pan: (x, y) =>
        selection.call(
          behavior.translateBy,
          x / zoomTransform(canvas).k,
          y / zoomTransform(canvas).k,
        ),
      focus: (id) => {
        const position = layout.positions[id];
        if (!position) return;
        if (!width || !height) return;
        const current = zoomTransform(canvas);
        // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local lookup, not reactive state
        const related = new Set([id]);
        if (selectedId === id) {
          for (const edge of edges) {
            if (edge.source === id || edge.target === id) {
              related.add(edge.source);
              related.add(edge.target);
            }
          }
        }
        const bounds = [...related]
          .map((key) => layout.positions[key])
          .filter((point) => point !== undefined);
        let minX = Math.min(...bounds.map((point) => point.x));
        let minY = Math.min(...bounds.map((point) => point.y));
        let maxX = Math.max(...bounds.map((point) => point.x + 212));
        let maxY = Math.max(...bounds.map((point) => point.y + 104));
        let k = Math.min(
          current.k,
          (width - 48) / (maxX - minX),
          (height - 48) / (maxY - minY),
        );
        // A high-degree service must remain readable; users can fit the whole map explicitly.
        if (k < Math.min(0.5, current.k)) {
          minX = position.x;
          minY = position.y;
          maxX = minX + 212;
          maxY = minY + 104;
          k = current.k;
        }
        k = Math.max(0.15, k);
        const x = width / 2 - ((width / 2 - current.x) * k) / current.k;
        const y = height / 2 - ((height / 2 - current.y) * k) / current.k;
        const left = minX * k + x;
        const top = minY * k + y;
        const right = maxX * k + x;
        const bottom = maxY * k + y;
        const dx =
          left < 24 ? 24 - left : right > width - 24 ? width - 24 - right : 0;
        const dy =
          top < 24 ? 24 - top : bottom > height - 24 ? height - 24 - bottom : 0;
        if (dx || dy || k !== current.k) set(x + dx, y + dy, k);
      },
    };
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const previousWidth = width;
      const previousHeight = height;
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      // Preserve the user's point of interest as the right rail opens or closes.
      if (!previousWidth || !previousHeight) fit();
      else {
        const current = zoomTransform(canvas);
        set(
          current.x + (width - previousWidth) / 2,
          current.y + (height - previousHeight) / 2,
          current.k,
        );
        if (selectedId) controls?.focus(selectedId);
      }
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      selection.on(".zoom", null);
      cancelAnimationFrame(frame);
    };
  });

  $effect(() => {
    const id = selectedId;
    if (id && controls) untrack(() => controls?.focus(id));
  });

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      onclear();
      return;
    }
    if (event.target !== canvas) return;
    if (
      [
        "+",
        "=",
        "-",
        "0",
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
      ].includes(event.key)
    )
      event.preventDefault();
    if (event.key === "+" || event.key === "=") controls?.scale(1.2);
    else if (event.key === "-") controls?.scale(1 / 1.2);
    else if (event.key === "0") controls?.fit();
    else if (event.key === "ArrowLeft") controls?.pan(60, 0);
    else if (event.key === "ArrowRight") controls?.pan(-60, 0);
    else if (event.key === "ArrowUp") controls?.pan(0, 60);
    else if (event.key === "ArrowDown") controls?.pan(0, -60);
  };
</script>

<div
  bind:this={canvas}
  class="map-viewport absolute inset-0 overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
  class:dragging
  role="region"
  aria-label="Interactive service map"
  aria-describedby={`${instanceId}-help`}
  tabindex="0"
  onkeydown={onKeydown}
  onclick={(event) => {
    if (!(event.target as Element).closest("button,a")) onclear();
  }}
>
  <p id={`${instanceId}-help`} class="sr-only">
    Drag to pan, scroll or pinch to zoom. Use arrow keys to pan, plus and minus
    to zoom, and zero to fit. Tab to a service and press Enter to inspect it.
    Escape closes service details.
  </p>
  <div
    class="map-grid pointer-events-none absolute inset-0"
    aria-hidden="true"
    style:background-size={`${24 * viewport.k}px ${24 * viewport.k}px`}
    style:background-position={`${viewport.x}px ${viewport.y}px`}
  ></div>
  <div
    bind:this={layer}
    data-testid="service-map-layer"
    class="absolute top-0 left-0 origin-top-left will-change-transform"
    style:width={`${layout.width}px`}
    style:height={`${layout.height}px`}
  >
    <svg
      class="pointer-events-none absolute inset-0 overflow-visible"
      width={layout.width}
      height={layout.height}
      aria-hidden="true"
    >
      <defs
        ><marker
          id={`${instanceId}-arrow`}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
          ><path
            d="M 1 1 L 7 4 L 1 7"
            fill="none"
            stroke="var(--muted-foreground)"
            stroke-width="1.2"
          /></marker
        ></defs
      >
      {#each connections as connection (JSON.stringify( [connection.source, connection.target], ))}
        <path
          d={connection.path}
          fill="none"
          stroke="var(--muted-foreground)"
          stroke-width="1"
          marker-end={`url(#${instanceId}-arrow)`}
          opacity={connection.dimmed ? 0.15 : 0.65}
        />
      {/each}
    </svg>
    {#each connections as connection (JSON.stringify( [connection.source, connection.target], ))}
      {#if connection.label}
        <span
          class="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded border bg-background px-1.5 py-0.5 text-[11px] leading-none text-muted-foreground tabular-nums"
          style:left={`${connection.label.x}px`}
          style:top={`${connection.label.y}px`}
          style:opacity={connection.dimmed ? 0.2 : 1}
          aria-hidden="true">{number.format(connection.total)}</span
        >
      {/if}
    {/each}
    {#each nodes as service (service.id)}
      {@const position = layout.positions[service.id]}
      {#if position}
        <div
          class="absolute"
          style:left={`${position.x}px`}
          style:top={`${position.y}px`}
        >
          <ServiceNode
            {service}
            selected={selectedId === service.id}
            dimmed={!emphasized.has(service.id)}
            onselect={() => onselect(service.id)}
            onfocus={() => controls?.focus(service.id)}
          />
        </div>
      {/if}
    {/each}
  </div>
</div>
<div
  class="absolute right-3 bottom-3 flex items-center gap-0.5 rounded-lg border bg-card p-0.5"
  role="group"
  aria-label="Map zoom"
>
  <Button
    variant="ghost"
    size="icon-sm"
    aria-label="Zoom out"
    disabled={viewport.k <= 0.15}
    onclick={() => controls?.scale(1 / 1.2)}><IconMinus /></Button
  >
  <span
    class="w-12 text-center text-xs text-muted-foreground tabular-nums"
    aria-live="off">{Math.round(viewport.k * 100)}%</span
  >
  <Button
    variant="ghost"
    size="icon-sm"
    aria-label="Zoom in"
    disabled={viewport.k >= 1.75}
    onclick={() => controls?.scale(1.2)}><IconPlus /></Button
  >
  <span class="mx-1 h-4 border-l"></span>
  <Button
    variant="ghost"
    size="icon-sm"
    aria-label="Fit map to view"
    onclick={() => controls?.fit()}><IconFocusCentered /></Button
  >
</div>

<style>
  .map-grid {
    background-image: radial-gradient(
      circle,
      var(--input) 0.7px,
      transparent 0.8px
    );
  }
  .map-viewport {
    touch-action: none;
    cursor: grab;
  }
  .map-viewport.dragging {
    cursor: grabbing;
  }
  .map-viewport :global(button) {
    cursor: pointer;
  }
</style>
