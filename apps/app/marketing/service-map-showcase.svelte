<script lang="ts">
  import ServiceMap from "../src/routes/(dashboard)/a/[app_id]/service-map/_components/service-map.svelte";
  import type { ServiceGraph } from "../src/routes/(dashboard)/a/[app_id]/service-map/types";
  import type { TimeFilter } from "$lib/core/time-filter";
  let time = $state<TimeFilter>({ kind: "preset", preset: "last_hour" });
  let loading = $state(false);
  const graph: ServiceGraph = {
    startAtUtc: "2026-12-11T08:00:00.000Z",
    endAtUtc: "2026-12-11T09:00:00.000Z",
    truncated: false,
    nodes: [
      {
        id: "storefront",
        technology: "sveltekit",
        name: "storefront",
        kind: "service",
        total: 312408,
        errors: 94,
        errorRate: 94 / 312408,
        p95LatencyMs: 132,
      },
      {
        id: "api-gateway",
        technology: "go",
        name: "api-gateway",
        kind: "service",
        total: 486210,
        errors: 972,
        errorRate: 972 / 486210,
        p95LatencyMs: 86,
      },
      {
        id: "checkout",
        technology: "nodejs",
        name: "checkout",
        kind: "service",
        total: 48210,
        errors: 81,
        errorRate: 81 / 48210,
        p95LatencyMs: 214,
      },
      {
        id: "payments",
        technology: "go",
        name: "payments",
        kind: "service",
        total: 24800,
        errors: 942,
        errorRate: 942 / 24800,
        p95LatencyMs: 842,
      },
      {
        id: "inventory",
        technology: "python",
        name: "inventory",
        kind: "service",
        total: 89642,
        errors: 18,
        errorRate: 18 / 89642,
        p95LatencyMs: 174,
      },
      {
        id: "notifications",
        technology: "nodejs",
        name: "notifications",
        kind: "service",
        total: 16240,
        errors: 0,
        errorRate: 0,
        p95LatencyMs: 219,
      },
      {
        id: "external:database:postgres",
        technology: "postgresql",
        name: "postgres",
        kind: "database",
        total: 116240,
        errors: 31,
        errorRate: 31 / 116240,
        p95LatencyMs: 41,
      },
      {
        id: "external:database:redis",
        technology: "redis",
        name: "redis",
        kind: "database",
        total: 64210,
        errors: 0,
        errorRate: 0,
        p95LatencyMs: 12,
      },
      {
        id: "external:external:api.stripe.com",
        name: "api.stripe.com",
        technology: "stripe",
        kind: "external",
        total: 12400,
        errors: 471,
        errorRate: 471 / 12400,
        p95LatencyMs: 816,
      },
    ],
    edges: [
      {
        source: "storefront",
        target: "api-gateway",
        total: 48210,
        errors: 81,
        errorRate: 81 / 48210,
      },
      {
        source: "storefront",
        target: "notifications",
        total: 7920,
        errors: 0,
        errorRate: 0,
      },
      {
        source: "api-gateway",
        target: "checkout",
        total: 46710,
        errors: 81,
        errorRate: 81 / 46710,
      },
      {
        source: "api-gateway",
        target: "payments",
        total: 12400,
        errors: 471,
        errorRate: 471 / 12400,
      },
      {
        source: "api-gateway",
        target: "inventory",
        total: 12100,
        errors: 18,
        errorRate: 18 / 12100,
      },
      {
        source: "checkout",
        target: "external:database:postgres",
        total: 58320,
        errors: 31,
        errorRate: 31 / 58320,
      },
      {
        source: "payments",
        target: "external:external:api.stripe.com",
        total: 12400,
        errors: 471,
        errorRate: 471 / 12400,
      },
      {
        source: "payments",
        target: "external:database:redis",
        total: 19400,
        errors: 0,
        errorRate: 0,
      },
      {
        source: "inventory",
        target: "external:database:redis",
        total: 44810,
        errors: 0,
        errorRate: 0,
      },
    ],
  };
</script>

<ServiceMap
  graph={new URLSearchParams(window.location.search).get("empty") === "1"
    ? { ...graph, nodes: [], edges: [] }
    : graph}
  {time}
  {loading}
  onTimeChange={(value) => {
    time = value;
  }}
  onRefresh={async () => {
    loading = true;
    await new Promise((resolve) => setTimeout(resolve, 400));
    loading = false;
  }}
/>
