<script lang="ts">
  import { page } from "$app/state";
  import ServiceIcon from "./service-icon.svelte";
  import { serviceIdentityLabel } from "../service-identity";
  import { cn } from "@repo/components";
  import { Button } from "@repo/components/ui/button";
  import { IconArrowRight } from "@tabler/icons-svelte";
  import type { ServiceGraph, ServiceNode } from "../types";

  let {
    service,
    graph,
    onselect,
  }: {
    service: ServiceNode;
    graph: ServiceGraph;
    onselect: (id: string) => void;
  } = $props();
  const params = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- rebuilt by $derived, never mutated afterwards
    const value = new URLSearchParams({
      start: graph.startAtUtc,
      end: graph.endAtUtc,
    });
    value.append(
      "filter",
      JSON.stringify({
        attribute:
          service.kind === "service" ? "service.name" : "dependency.name",
        operator: "eq",
        value: service.name,
      }),
    );
    return value;
  });
  const number = new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const percent = new Intl.NumberFormat("en", {
    style: "percent",
    maximumFractionDigits: 2,
  });
</script>

<div class="flex min-h-0 flex-1 flex-col" data-testid="service-inspector">
  <div class="min-h-0 flex-1 overflow-y-auto">
    <div class="flex items-center gap-3 px-3 py-4">
      <ServiceIcon {service} class="size-5" />
      <div class="min-w-0">
        <p class="text-sm font-medium">{serviceIdentityLabel(service)}</p>
        <p class="mt-0.5 text-xs text-muted-foreground">
          {service.kind === "service"
            ? "Instrumented service"
            : service.kind === "database"
              ? "External database"
              : service.kind === "messaging"
                ? "External messaging"
                : "External API"}
        </p>
      </div>
    </div>
    <dl
      class="grid grid-cols-2 gap-x-5 gap-y-4 border-t px-3 pt-4 pb-5 text-xs tabular-nums"
    >
      <div>
        <dt class="text-muted-foreground">
          {service.kind === "service" ? "Spans" : "Calls"}
        </dt>
        <dd class="mt-1 text-base font-medium">
          {service.total.toLocaleString()}
        </dd>
      </div>
      <div>
        <dt class="text-muted-foreground">p95 latency</dt>
        <dd class="mt-1 text-base font-medium">
          {service.p95LatencyMs < 1000
            ? `${Math.round(service.p95LatencyMs)} ms`
            : `${(service.p95LatencyMs / 1000).toFixed(2)} s`}
        </dd>
      </div>
      <div>
        <dt class="text-muted-foreground">Errors</dt>
        <dd
          class={cn(
            "mt-1 text-base font-medium",
            service.errors > 0 && "text-destructive",
          )}
        >
          {service.errors.toLocaleString()}
        </dd>
      </div>
      <div>
        <dt class="text-muted-foreground">Error rate</dt>
        <dd
          class={cn(
            "mt-1 text-base font-medium",
            service.errorRate >= 0.01 && "text-destructive",
          )}
        >
          {service.errorRate > 0 && service.errorRate < 0.0001
            ? "<0.01%"
            : percent.format(service.errorRate)}
        </dd>
      </div>
    </dl>
    {#if service.kind !== "service"}<p
        class="px-3 pb-4 text-xs leading-relaxed text-muted-foreground"
      >
        Latency and errors are measured by the calling services.
      </p>{/if}
    {#each ["Upstream", "Downstream"] as direction (direction)}
      {@const connections = graph.edges
        .filter(
          (edge) =>
            // Queue traffic is listed via the queue node, not as a direct link.
            !edge.via &&
            (direction === "Upstream"
              ? edge.target === service.id
              : edge.source === service.id),
        )
        .sort((a, b) => b.total - a.total)}
      {#if connections.length}
        <section class="border-t py-3" aria-label={direction}>
          <h2 class="mb-2 px-3 text-xs font-medium text-muted-foreground">
            {direction}<span class="ml-1.5 font-normal tabular-nums"
              >{connections.length}</span
            >
          </h2>
          {#each connections as connection, index (index)}
            {@const target = graph.nodes.find(
              (node) =>
                node.id ===
                (direction === "Upstream"
                  ? connection.source
                  : connection.target),
            )}
            {#if target}
              <Button
                variant="ghost"
                class="mx-1.5 h-auto min-h-12 w-[calc(100%-0.75rem)] justify-between gap-3 px-1.5 py-2 text-sm font-normal"
                aria-label={`Inspect ${target.name}, ${direction.toLowerCase()}`}
                onclick={() => onselect(target.id)}
              >
                <span class="flex min-w-0 items-center gap-2.5">
                  <ServiceIcon service={target} />
                  <span class="min-w-0 text-left">
                    <span class="block truncate">{target.name}</span>
                    <span class="mt-0.5 block text-xs text-muted-foreground"
                      >{serviceIdentityLabel(target)}</span
                    >
                  </span>
                </span>
                <span
                  class="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums"
                >
                  <span class="text-right"
                    ><span class="block"
                      >{number.format(connection.total)} calls</span
                    ><span
                      class={cn(
                        "mt-0.5 block",
                        connection.errorRate >= 0.01 && "text-destructive",
                      )}
                      >{connection.errorRate > 0 &&
                      connection.errorRate < 0.0001
                        ? "<0.01%"
                        : percent.format(connection.errorRate)} errors</span
                    ></span
                  >
                  <IconArrowRight class="size-3.5" />
                </span>
              </Button>
            {/if}
          {/each}
        </section>
      {/if}
    {/each}
    {#if !graph.edges.some((edge) => edge.source === service.id || edge.target === service.id)}<p
        class="p-3 text-sm text-muted-foreground"
      >
        No connections observed in this time range.
      </p>{/if}
  </div>
  <div class="border-t p-3">
    <Button
      href={`/a/${page.params.app_id}/traces?${params}`}
      class="w-full"
      size="sm">View traces<IconArrowRight data-slot="button-icon" /></Button
    >
  </div>
</div>
