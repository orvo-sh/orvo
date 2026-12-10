import samples from "./samples.json";
import {
  dashboardDefinitionSchema,
  type DashboardPanel,
} from "../src/lib/dashboards/schema";

// Fixed, synthetic data. Counts, breakdowns, rates and time buckets reconcile.
const endAt = "2026-11-26T14:30:00+02:00";
const startAt = "2026-11-26T13:30:00+02:00";
const series = (values: [string, number][], previous?: number) =>
  values.map(([name, value]) => ({
    name,
    value,
    previousValue: previous ?? null,
    buckets: [] as { time: string; value: number }[],
  }));
const signal = (values: [string, number][], unit = "", previous?: number) => ({
  series: series(values, previous),
  logs: [] as {
    time: string;
    service: string;
    severity: string;
    message: string;
  }[],
  unit,
  total: values.reduce((sum, [, value]) => sum + value, 0),
  seriesCount: values.length,
  queriedAt: endAt,
  startAt,
  endAt,
});
const timeline = (values: [string, number][], unit = "", _mode = "count") => ({
  ...signal(values, unit),
  series: series(values).map((s) => ({
    ...s,
    buckets: (samples[s.name as keyof typeof samples] ?? []).map(
      (value, index) => ({
        time: new Date(
          new Date(startAt).getTime() + index * 30000,
        ).toISOString(),
        value,
      }),
    ),
  })),
});
const panel = (
  title: string,
  visualization: DashboardPanel["visualization"],
  position: [number, number, number, number],
  data: ReturnType<typeof signal>,
  options: Partial<DashboardPanel> = {},
) => ({
  panel: {
    id: title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"),
    title,
    visualization,
    x: position[0],
    y: position[1],
    w: position[2],
    h: position[3],
    source: "traces",
    measure: "count",
    aggregation: "avg",
    metricName: "",
    service: "",
    environment: "production",
    groupBy: "none",
    unit: "auto",
    text: "",
    ...options,
  } as DashboardPanel,
  data,
});
const metrics = { source: "metrics", measure: "value", unit: "%" } as const;
const logs = { source: "logs" } as const;
const endpoints: [string, number][] = [
  ["GET /api/products", 172840],
  ["POST /api/events", 124680],
  ["GET /api/orders", 86320],
  ["POST /api/checkout", 52840],
  ["GET /api/customers", 36000],
];
const modelRequests: [string, number][] = [
  ["gpt-4.1-mini", 8840],
  ["gpt-4.1", 4260],
  ["claude-sonnet-4-5", 3180],
  ["gemini-2.5-flash", 2140],
];
const dashboards = [
  {
    slug: "api-monitoring",
    name: "API monitoring",
    fixtures: [
      panel(
        "Requests",
        "stat",
        [0, 0, 8, 3],
        signal([["All", 472680]], "", 438220),
        { traceScope: "server" },
      ),
      panel(
        "Error rate",
        "stat",
        [8, 0, 8, 3],
        signal([["All", 0.24]], "%", 0.31),
        { measure: "error_rate", traceScope: "server" },
      ),
      panel(
        "p95 latency",
        "stat",
        [16, 0, 8, 3],
        signal([["All", 142]], "ms", 158),
        { measure: "duration", aggregation: "p95", traceScope: "server" },
      ),
      panel("Requests by endpoint", "bar", [0, 3, 12, 7], signal(endpoints), {
        groupBy: "endpoint",
        traceScope: "server",
      }),
      panel(
        "Slowest endpoints · p95",
        "table",
        [12, 3, 12, 7],
        signal(
          [
            ["POST /api/checkout", 842],
            ["GET /api/reports", 624],
            ["POST /api/orders", 318],
            ["GET /api/customers", 218],
            ["GET /api/products", 96],
            ["POST /api/events", 42],
          ],
          "ms",
        ),
        {
          measure: "duration",
          aggregation: "p95",
          groupBy: "endpoint",
          traceScope: "server",
        },
      ),
      panel(
        "HTTP status codes",
        "donut",
        [0, 10, 12, 7],
        signal([
          ["200", 438680],
          ["201", 24800],
          ["204", 6200],
          ["400", 1280],
          ["401", 586],
          ["500", 1134],
        ]),
        { groupBy: "http_status", traceScope: "server" },
      ),
      panel(
        "Requests by service",
        "bar",
        [12, 10, 12, 7],
        signal([
          ["catalog-api", 172840],
          ["ingest-service", 124680],
          ["orders-api", 86320],
          ["payments-service", 52840],
          ["customer-api", 36000],
        ]),
        { groupBy: "service", traceScope: "server" },
      ),
    ],
  },
  {
    slug: "ai-llm-monitoring",
    name: "AI & LLM monitoring",
    fixtures: [
      panel(
        "AI requests",
        "stat",
        [0, 0, 8, 3],
        signal([["All", 18420]], "", 16890),
        { traceScope: "ai" },
      ),
      panel(
        "Total tokens",
        "stat",
        [8, 0, 8, 3],
        signal([["All", 73800000]], "tokens", 68100000),
        { traceScope: "ai", measure: "total_tokens" },
      ),
      panel(
        "p95 generation latency",
        "stat",
        [16, 0, 8, 3],
        signal([["All", 2840]], "ms", 3120),
        { traceScope: "ai", measure: "duration", aggregation: "p95" },
      ),
      panel(
        "Token consumption over time",
        "time_series",
        [0, 3, 24, 8],
        timeline(
          [
            ["gpt-4.1-mini", 27200000],
            ["gpt-4.1", 22100000],
            ["claude-sonnet-4-5", 16700000],
            ["gemini-2.5-flash", 7800000],
          ],
          "tokens",
        ),
        { traceScope: "ai", measure: "total_tokens", groupBy: "model" },
      ),
      panel("Requests by model", "bar", [0, 11, 12, 6], signal(modelRequests), {
        traceScope: "ai",
        groupBy: "model",
      }),
      panel(
        "Token consumption by provider",
        "bar",
        [12, 11, 12, 6],
        signal(
          [
            ["OpenAI", 49300000],
            ["Anthropic", 16700000],
            ["Google", 7800000],
          ],
          "tokens",
        ),
        { traceScope: "ai", measure: "total_tokens", groupBy: "provider" },
      ),
    ],
  },
  {
    slug: "infrastructure-monitoring",
    name: "Infrastructure monitoring",
    fixtures: [
      panel("Active hosts", "stat", [0, 0, 8, 3], signal([["All", 8]], "", 8), {
        ...metrics,
        unit: "auto",
        metricName: "system.host.count",
      }),
      panel(
        "Network ingress",
        "stat",
        [8, 0, 8, 3],
        signal([["All", 24.8 * 1024 ** 2]], "bytes/s", 22.6 * 1024 ** 2),
        {
          ...metrics,
          unit: "bytes/s",
          aggregation: "rate_per_sec",
          metricName: "system.network.io",
          metricState: "receive",
        },
      ),
      panel(
        "Network egress",
        "stat",
        [16, 0, 8, 3],
        signal([["All", 12.4 * 1024 ** 2]], "bytes/s", 11.8 * 1024 ** 2),
        {
          ...metrics,
          unit: "bytes/s",
          aggregation: "rate_per_sec",
          metricName: "system.network.io",
          metricState: "transmit",
        },
      ),
      panel(
        "CPU utilisation",
        "gauge",
        [0, 3, 8, 6],
        signal([["All", 34.2]], "%"),
        {
          ...metrics,
          metricName: "system.cpu.utilization",
          gaugeMin: 0,
          gaugeMax: 100,
        },
      ),
      panel(
        "Memory utilisation",
        "gauge",
        [8, 3, 8, 6],
        signal([["All", 62.8]], "%"),
        {
          ...metrics,
          metricName: "system.memory.utilization",
          gaugeMin: 0,
          gaugeMax: 100,
        },
      ),
      panel(
        "Disk utilisation",
        "gauge",
        [16, 3, 8, 6],
        signal([["All", 48.7]], "%"),
        {
          ...metrics,
          metricName: "system.filesystem.utilization",
          gaugeMin: 0,
          gaugeMax: 100,
        },
      ),
      panel(
        "CPU utilisation over time",
        "time_series",
        [0, 9, 12, 6],
        timeline(
          [
            ["api-01", 28.6],
            ["worker-01", 46.8],
            ["db-01", 37.2],
          ],
          "%",
          "resource",
        ),
        { ...metrics, metricName: "system.cpu.utilization", groupBy: "host" },
      ),
      panel(
        "Network ingress by host",
        "time_series",
        [12, 9, 12, 6],
        timeline(
          [
            ["edge-01", 14.6 * 1024 ** 2],
            ["edge-02", 10.2 * 1024 ** 2],
          ],
          "bytes/s",
          "resource",
        ),
        {
          ...metrics,
          unit: "bytes/s",
          metricName: "system.network.io",
          aggregation: "rate_per_sec",
          metricState: "receive",
          groupBy: "host",
        },
      ),
      panel(
        "Memory utilisation by host",
        "bar",
        [0, 15, 12, 7],
        signal(
          [
            ["db-01", 88],
            ["ingest-01", 79],
            ["worker-01", 72],
            ["api-01", 64],
            ["api-02", 58],
          ],
          "%",
        ),
        {
          ...metrics,
          metricName: "system.memory.utilization",
          groupBy: "host",
        },
      ),
      panel(
        "Disk utilisation by host",
        "table",
        [12, 15, 12, 7],
        signal(
          [
            ["db-01", 78.4],
            ["ingest-01", 62.1],
            ["worker-01", 43.2],
            ["api-01", 32.6],
            ["api-02", 28.4],
          ],
          "%",
        ),
        {
          ...metrics,
          metricName: "system.filesystem.utilization",
          groupBy: "host",
        },
      ),
    ],
  },
  {
    slug: "error-monitoring",
    name: "Error monitoring",
    fixtures: [
      panel(
        "Total logs",
        "stat",
        [0, 0, 8, 3],
        signal([["All", 284600]], "", 268200),
        logs,
      ),
      panel(
        "Errors",
        "stat",
        [8, 0, 8, 3],
        signal([["ERROR", 1284]], "", 1568),
        { ...logs, groupBy: "severity" },
      ),
      panel(
        "Error rate",
        "stat",
        [16, 0, 8, 3],
        signal([["All", (1284 / 284600) * 100]], "%", (1568 / 268200) * 100),
        { ...logs, measure: "error_rate" },
      ),
      panel(
        "Errors and warnings over time",
        "time_series",
        [0, 3, 24, 7],
        timeline([
          ["ERROR", 1284],
          ["WARN", 8436],
        ]),
        { ...logs, groupBy: "severity" },
      ),
      panel(
        "Log severity",
        "donut",
        [0, 10, 7, 9],
        signal([
          ["INFO", 274880],
          ["WARN", 8436],
          ["ERROR", 1284],
        ]),
        { ...logs, groupBy: "severity" },
      ),
      panel(
        "Errors by service",
        "bar",
        [7, 10, 7, 9],
        signal([
          ["payments-service", 642],
          ["ingest-service", 312],
          ["api-gateway", 214],
          ["auth-service", 116],
        ]),
        { ...logs, groupBy: "service" },
      ),
      panel(
        "Recent error logs",
        "logs",
        [14, 10, 10, 9],
        {
          ...signal([]),
          logs: [
            {
              time: "2026-11-26T14:29:48+02:00",
              severity: "ERROR",
              service: "payments-service",
              message: "Connection pool exhausted after 5s wait",
            },
            {
              time: "2026-11-26T14:29:36+02:00",
              severity: "ERROR",
              service: "ingest-service",
              message: "Failed to flush telemetry batch: write timeout",
            },
            {
              time: "2026-11-26T14:29:22+02:00",
              severity: "WARN",
              service: "api-gateway",
              message: "Upstream request exceeded 2s timeout",
            },
            {
              time: "2026-11-26T14:28:59+02:00",
              severity: "ERROR",
              service: "auth-service",
              message: "Token verification failed: signing key expired",
            },
            {
              time: "2026-11-26T14:28:44+02:00",
              severity: "ERROR",
              service: "payments-service",
              message: "Payment provider returned 503; retry scheduled",
            },
          ],
        },
        logs,
      ),
    ],
  },
];

// Curated scenarios: a checkout regression, an AI routing shift, a saturated
// database host, and a short error burst followed by recovery.
const api = dashboards[0]!;
api.fixtures[0]!.data = signal([["All", 472680]], "", 438220);
api.fixtures[1]!.data = signal([["All", 0.86]], "%", 0.21);
api.fixtures[2]!.data = signal([["All", 386]], "ms", 164);
api.fixtures[2]!.panel.title = "p95 request latency";
api.fixtures[4]!.data = signal(
  [
    ["POST /v1/payments/confirm", 1842],
    ["POST /v1/checkout", 986],
    ["GET /v1/orders/:id", 412],
    ["GET /v1/inventory", 187],
    ["POST /v1/events", 84],
    ["GET /health", 12],
  ],
  "ms",
);
api.fixtures[3]!.data = signal([
  ["POST /v1/events", 164820],
  ["GET /v1/products", 128640],
  ["GET /v1/orders/:id", 86320],
  ["POST /v1/checkout", 52840],
  ["GET /v1/inventory", 40060],
]);
api.fixtures[5]!.data = signal([
  ["200", 361240],
  ["201", 78600],
  ["304", 25440],
  ["429", 3335],
  ["500", 2840],
  ["502", 1225],
]);
api.fixtures[6]!.panel.title = "Error rate by endpoint";
api.fixtures[6]!.panel.visualization = "table";
api.fixtures[6]!.panel.measure = "error_rate";
api.fixtures[6]!.panel.groupBy = "endpoint";
api.fixtures[6]!.data = signal(
  [
    ["POST /v1/payments/confirm", 3.84],
    ["POST /v1/checkout", 1.26],
    ["GET /v1/orders/:id", 0.42],
    ["GET /v1/inventory", 0.18],
    ["POST /v1/events", 0.06],
    ["GET /v1/products", 0.02],
  ],
  "%",
);

const infrastructure = dashboards[2]!;
for (const f of infrastructure.fixtures) {
  if (f.panel.visualization === "gauge") f.panel.h = 5;
  else if (f.panel.visualization === "time_series") {
    f.panel.y = 8;
    f.panel.h = 5;
  } else if (f.panel.y >= 15) {
    f.panel.y = 13;
    f.panel.h = 6;
  }
}
infrastructure.fixtures[4]!.data = signal([["All", 76.2]], "%");
infrastructure.fixtures[5]!.data = signal([["All", 96.8]], "%");
infrastructure.fixtures[5]!.panel.aggregation = "max";
infrastructure.fixtures[5]!.panel.title = "Highest disk utilisation";
infrastructure.fixtures[9]!.data.series[0]!.value = 96.8;

for (const dashboard of dashboards) {
  dashboardDefinitionSchema.parse({
    name: dashboard.name,
    timeRange: "last_hour",
    panels: dashboard.fixtures.map((f) => f.panel),
  });
}
const queryFields = [
  "source",
  "measure",
  "aggregation",
  "metricName",
  "metricState",
  "groupBy",
  "traceScope",
  "visualization",
] as const;
const findPanelData = (input: DashboardPanel) => {
  const dashboard =
    dashboards.find(
      (d) =>
        d.slug === new URLSearchParams(window.location.search).get("dashboard"),
    ) ?? dashboards[0];
  const fixture = dashboard.fixtures.find((f) =>
    queryFields.every((key) => f.panel[key] === input[key]),
  );
  if (!fixture) throw new Error(`Missing fixture: ${JSON.stringify(input)}`);
  return { success: true as const, data: fixture.data };
};
const cartlaneDeployments = [
  {
    id: "dep_01je8k9v7m0001",
    service: "payments-service",
    environment: "production",
    version: "v2.14.3",
    commitSha: "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    commitMessage: "feat: tighten pg-pool checkout acquisition timeout to 1800ms",
    repositoryUrl: "https://github.com/cartlane/payments",
    author: "Alex Rivera",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: new Date("2026-11-26T12:24:00Z"),
    commitUrl: "https://github.com/cartlane/payments/commit/9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
  },
  {
    id: "dep_01je8k9v7m0002",
    service: "checkout-api",
    environment: "production",
    version: "v2.14.2",
    commitSha: "4a10bc9e2f3d8a7b6c5e4d3f2a1b0c9d8e7f6a5b",
    commitMessage: "chore: upgrade stripe sdk and retry backoff jitter",
    repositoryUrl: "https://github.com/cartlane/checkout",
    author: "Maria Gomez",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: new Date("2026-11-26T10:15:00Z"),
    commitUrl: "https://github.com/cartlane/checkout/commit/4a10bc9e2f3d8a7b6c5e4d3f2a1b0c9d8e7f6a5b",
  },
  {
    id: "dep_01je8k9v7m0003",
    service: "inventory-service",
    environment: "production",
    version: "v1.9.0",
    commitSha: "77de01a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3",
    commitMessage: "fix: skip stale reservation lock cleanup on read replicas",
    repositoryUrl: "https://github.com/cartlane/inventory",
    author: "Sam Chen",
    authorAvatarUrl: null,
    status: "failed" as const,
    deployedAt: new Date("2026-11-26T07:40:00Z"),
    commitUrl: "https://github.com/cartlane/inventory/commit/77de01a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3",
  },
  {
    id: "dep_01je8k9v7m0004",
    service: "cart-service",
    environment: "production",
    version: "v1.8.4",
    commitSha: "3b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c",
    commitMessage: "perf: cache regional tax lookup per currency",
    repositoryUrl: "https://github.com/cartlane/cart",
    author: "Decie Femayi",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: new Date("2026-11-25T16:20:00Z"),
    commitUrl: "https://github.com/cartlane/cart/commit/3b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c",
  },
  {
    id: "dep_01je8k9v7m0005",
    service: "shipping-service",
    environment: "production",
    version: "v3.2.1",
    commitSha: "c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0",
    commitMessage: "feat: add carrier rate fallback for EU central routes",
    repositoryUrl: "https://github.com/cartlane/shipping",
    author: "Alex Rivera",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: new Date("2026-11-24T11:05:00Z"),
    commitUrl: "https://github.com/cartlane/shipping/commit/c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0",
  },
];

export { cartlaneDeployments, dashboards, findPanelData };
