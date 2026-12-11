<script lang="ts">
  import { cn } from "@repo/components";
  import ServiceIcon from "./service-icon.svelte";
  import type { ServiceNode } from "../types";

  let {
    service,
    selected,
    dimmed,
    onselect,
    onfocus,
  }: {
    service: ServiceNode;
    selected: boolean;
    dimmed: boolean;
    onselect: () => void;
    onfocus: () => void;
  } = $props();
  const number = new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const percent = new Intl.NumberFormat("en", {
    style: "percent",
    maximumFractionDigits: 1,
  });
</script>

<button
  type="button"
  data-service-node={service.id}
  aria-label={`Inspect ${service.name}`}
  aria-pressed={selected}
  onclick={onselect}
  onfocus={(event) => {
    if (event.currentTarget.matches(":focus-visible")) onfocus();
  }}
  class={cn(
    "flex h-26 w-53 flex-col gap-2 rounded-lg bg-card p-3 text-left shadow-xs ring-1 ring-foreground/10 transition-[box-shadow,opacity] duration-150 outline-none hover:shadow-sm hover:ring-foreground/20 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
    service.errorRate >= 0.01 && "ring-destructive/25",
    selected && "ring-primary/70",
    dimmed && "opacity-45",
  )}
>
  <span class="flex w-full min-w-0 items-center gap-2">
    <ServiceIcon {service} />
    <span class="truncate text-sm font-medium" title={service.name}
      >{service.name}</span
    >
  </span>
  <span
    class="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums"
  >
    <span
      >{number.format(service.total)}
      {service.kind === "service" ? "spans" : "calls"}</span
    >
    {#if service.kind !== "service"}<span>External</span>{/if}
  </span>
  <span
    class="flex w-full items-center justify-between gap-2 text-xs tabular-nums"
  >
    <span
      class={service.errorRate >= 0.01
        ? "text-destructive"
        : "text-muted-foreground"}
      >{service.errorRate > 0 && service.errorRate < 0.001
        ? "<0.1%"
        : percent.format(service.errorRate)} errors</span
    >
    <span class="text-muted-foreground"
      >p95 {service.p95LatencyMs < 1000
        ? `${Math.round(service.p95LatencyMs)} ms`
        : `${(service.p95LatencyMs / 1000).toFixed(2)} s`}</span
    >
  </span>
</button>
