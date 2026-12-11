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
        total: 342810,
        errors: 118,
        errorRate: 118 / 342810,
        p95LatencyMs: 124,
      },
      {
        id: "api-gateway",
        technology: "go",
        name: "api-gateway",
        kind: "service",
        total: 518420,
        errors: 1142,
        errorRate: 1142 / 518420,
        p95LatencyMs: 89,
      },
      {
        id: "auth-service",
        technology: "go",
        name: "auth-service",
        kind: "service",
        total: 148200,
        errors: 14,
        errorRate: 14 / 148200,
        p95LatencyMs: 38,
      },
      {
        id: "checkout-api",
        technology: "nodejs",
        name: "checkout-api",
        kind: "service",
        total: 64820,
        errors: 612,
        errorRate: 612 / 64820,
        p95LatencyMs: 412,
      },
      {
        id: "payments-service",
        technology: "go",
        name: "payments-service",
        kind: "service",
        total: 28450,
        errors: 1084,
        errorRate: 1084 / 28450,
        p95LatencyMs: 1820,
      },
      {
        id: "inventory-service",
        technology: "python",
        name: "inventory-service",
        kind: "service",
        total: 94180,
        errors: 24,
        errorRate: 24 / 94180,
        p95LatencyMs: 162,
      },
      {
        id: "shipping-service",
        technology: "rust",
        name: "shipping-service",
        kind: "service",
        total: 41920,
        errors: 12,
        errorRate: 12 / 41920,
        p95LatencyMs: 94,
      },
      {
        id: "notifications",
        technology: "nodejs",
        name: "notifications",
        kind: "service",
        total: 22640,
        errors: 6,
        errorRate: 6 / 22640,
        p95LatencyMs: 186,
      },
      {
        id: "external:database:postgres",
        technology: "postgresql",
        name: "postgres",
        kind: "database",
        total: 178420,
        errors: 428,
        errorRate: 428 / 178420,
        p95LatencyMs: 84,
      },
      {
        id: "external:database:redis",
        technology: "redis",
        name: "redis",
        kind: "database",
        total: 132680,
        errors: 0,
        errorRate: 0,
        p95LatencyMs: 11,
      },
      {
        id: "external:messaging:kafka",
        technology: "kafka",
        name: "kafka",
        kind: "messaging",
        total: 48390,
        errors: 4,
        errorRate: 4 / 48390,
        p95LatencyMs: 28,
      },
      {
        id: "external:external:api.stripe.com",
        name: "api.stripe.com",
        technology: "stripe",
        kind: "external",
        total: 24180,
        errors: 648,
        errorRate: 648 / 24180,
        p95LatencyMs: 816,
      },
      {
        id: "external:external:api.resend.com",
        name: "api.resend.com",
        technology: "resend",
        kind: "external",
        total: 18420,
        errors: 6,
        errorRate: 6 / 18420,
        p95LatencyMs: 214,
      },
    ],
    edges: [
      {
        source: "storefront",
        target: "api-gateway",
        total: 312400,
        errors: 118,
        errorRate: 118 / 312400,
      },
      {
        source: "api-gateway",
        target: "auth-service",
        total: 148200,
        errors: 14,
        errorRate: 14 / 148200,
      },
      {
        source: "api-gateway",
        target: "checkout-api",
        total: 64820,
        errors: 612,
        errorRate: 612 / 64820,
      },
      {
        source: "api-gateway",
        target: "inventory-service",
        total: 52400,
        errors: 9,
        errorRate: 9 / 52400,
      },
      {
        source: "auth-service",
        target: "external:database:redis",
        total: 96400,
        errors: 0,
        errorRate: 0,
      },
      {
        source: "auth-service",
        target: "external:database:postgres",
        total: 34200,
        errors: 6,
        errorRate: 6 / 34200,
      },
      {
        source: "checkout-api",
        target: "payments-service",
        total: 28450,
        errors: 1084,
        errorRate: 1084 / 28450,
      },
      {
        source: "checkout-api",
        target: "inventory-service",
        total: 41780,
        errors: 15,
        errorRate: 15 / 41780,
      },
      {
        source: "checkout-api",
        target: "shipping-service",
        total: 41920,
        errors: 12,
        errorRate: 12 / 41920,
      },
      {
        source: "checkout-api",
        target: "notifications",
        total: 18420,
        errors: 6,
        errorRate: 6 / 18420,
      },
      {
        source: "checkout-api",
        target: "external:database:postgres",
        total: 62100,
        errors: 28,
        errorRate: 28 / 62100,
      },
      {
        source: "payments-service",
        target: "external:database:postgres",
        total: 44820,
        errors: 394,
        errorRate: 394 / 44820,
      },
      {
        source: "payments-service",
        target: "external:external:api.stripe.com",
        total: 24180,
        errors: 648,
        errorRate: 648 / 24180,
      },
      {
        source: "payments-service",
        target: "external:messaging:kafka",
        total: 27360,
        errors: 4,
        errorRate: 4 / 27360,
      },
      {
        source: "inventory-service",
        target: "external:database:postgres",
        total: 37300,
        errors: 0,
        errorRate: 0,
      },
      {
        source: "inventory-service",
        target: "external:database:redis",
        total: 24180,
        errors: 0,
        errorRate: 0,
      },
      {
        source: "shipping-service",
        target: "external:database:redis",
        total: 12100,
        errors: 0,
        errorRate: 0,
      },
      {
        source: "notifications",
        target: "external:messaging:kafka",
        total: 21030,
        errors: 0,
        errorRate: 0,
      },
      {
        source: "notifications",
        target: "external:external:api.resend.com",
        total: 18420,
        errors: 6,
        errorRate: 6 / 18420,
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
