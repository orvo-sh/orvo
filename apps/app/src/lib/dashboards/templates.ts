import { createDashboardPanel } from "./panels";
import type { DashboardPanel } from "./schema";

const dashboardTemplates = [
  {
    id: "overview",
    name: "Application overview",
    description: "Traffic, errors, and latency in one place.",
    panels: [
      {
        title: "Requests",
        visualization: "stat",
        traceScope: "server",
      },
      {
        title: "Request error rate",
        visualization: "stat",
        traceScope: "server",
        measure: "error_rate",
      },
      {
        title: "p95 request latency",
        visualization: "stat",
        traceScope: "server",
        measure: "duration",
        aggregation: "p95",
      },
      {
        title: "Requests over time",
        visualization: "time_series",
        traceScope: "server",
      },
      {
        title: "Request error rate over time",
        visualization: "time_series",
        traceScope: "server",
        measure: "error_rate",
      },
    ],
  },
  {
    id: "service-health",
    name: "Service health",
    description: "Identify failing services and performance regressions.",
    panels: [
      {
        title: "Error rate by service",
        visualization: "table",
        measure: "error_rate",
        groupBy: "service",
      },
      {
        title: "p95 latency by service",
        visualization: "table",
        measure: "duration",
        aggregation: "p95",
        groupBy: "service",
      },
      {
        title: "Span volume by service",
        visualization: "bar",
        groupBy: "service",
      },
      {
        title: "Service error trends",
        visualization: "time_series",
        measure: "error_rate",
        groupBy: "service",
      },
    ],
  },
  {
    id: "latency",
    name: "Latency and performance",
    description: "Understand response times, bottlenecks, and tail latency.",
    panels: [
      {
        title: "p50 request latency",
        visualization: "stat",
        traceScope: "server",
        measure: "duration",
        aggregation: "p50",
      },
      {
        title: "p95 request latency",
        visualization: "stat",
        traceScope: "server",
        measure: "duration",
        aggregation: "p95",
      },
      {
        title: "p99 request latency",
        visualization: "stat",
        traceScope: "server",
        measure: "duration",
        aggregation: "p99",
      },
      {
        title: "Tail latency over time",
        visualization: "time_series",
        traceScope: "server",
        measure: "duration",
        aggregation: "p99",
      },
      {
        title: "Slowest endpoints",
        visualization: "table",
        traceScope: "server",
        measure: "duration",
        aggregation: "p99",
        groupBy: "endpoint",
      },
      {
        title: "Latency by service",
        visualization: "bar",
        traceScope: "server",
        measure: "duration",
        aggregation: "p95",
        groupBy: "service",
      },
    ],
  },
  {
    id: "logs",
    name: "Log monitoring",
    description: "Track log volume, severity, and recent events.",
    panels: [
      {
        title: "Log count",
        visualization: "stat",
        source: "logs",
      },
      {
        title: "Log error rate",
        visualization: "stat",
        source: "logs",
        measure: "error_rate",
      },
      {
        title: "Log severity",
        visualization: "bar",
        source: "logs",
        groupBy: "severity",
      },
      {
        title: "Log volume by service",
        visualization: "time_series",
        source: "logs",
        groupBy: "service",
      },
      {
        title: "Recent events",
        visualization: "logs",
        source: "logs",
      },
    ],
  },
  {
    id: "infrastructure",
    name: "Infrastructure monitoring",
    description:
      "Monitor CPU, memory, disk usage, and network traffic by host.",
    panels: [
      {
        title: "CPU utilization",
        visualization: "time_series",
        source: "metrics",
        measure: "value",
        metricName: "system.cpu.utilization",
        metricState: "idle",
        metricTransform: "cpu_busy",
        groupBy: "host",
        unit: "%",
      },
      {
        title: "Memory utilization",
        visualization: "time_series",
        source: "metrics",
        measure: "value",
        metricName: "system.memory.utilization",
        metricState: "used",
        metricTransform: "percent",
        groupBy: "host",
        unit: "%",
      },
      {
        title: "Filesystem utilization",
        visualization: "time_series",
        source: "metrics",
        measure: "value",
        metricName: "system.filesystem.utilization",
        metricTransform: "percent",
        aggregation: "max",
        groupBy: "host",
        unit: "%",
      },
      {
        title: "Network I/O",
        visualization: "time_series",
        source: "metrics",
        measure: "value",
        metricName: "system.network.io",
        aggregation: "rate_per_sec",
        groupBy: "host",
        unit: "bytes/s",
      },
    ],
  },
  {
    id: "api",
    name: "API monitoring",
    description: "Track endpoint traffic, latency, and HTTP status codes.",
    panels: [
      {
        title: "Requests",
        visualization: "stat",
        traceScope: "server",
      },
      {
        title: "Request error rate",
        visualization: "stat",
        traceScope: "server",
        measure: "error_rate",
      },
      {
        title: "p95 request latency",
        visualization: "stat",
        traceScope: "server",
        measure: "duration",
        aggregation: "p95",
      },
      {
        title: "Requests by endpoint",
        visualization: "bar",
        traceScope: "server",
        groupBy: "endpoint",
      },
      {
        title: "p95 latency by endpoint",
        visualization: "table",
        traceScope: "server",
        measure: "duration",
        aggregation: "p95",
        groupBy: "endpoint",
      },
      {
        title: "HTTP status codes",
        visualization: "donut",
        traceScope: "server",
        groupBy: "http_status",
      },
      {
        title: "Error rate by endpoint",
        visualization: "table",
        traceScope: "server",
        measure: "error_rate",
        groupBy: "endpoint",
      },
    ],
  },
  {
    id: "ai-usage",
    name: "AI & LLM monitoring",
    description: "Monitor tokens, model latency, failures, and provider usage.",
    panels: [
      {
        title: "AI requests",
        visualization: "stat",
        traceScope: "ai",
      },
      {
        title: "Input tokens",
        visualization: "stat",
        traceScope: "ai",
        measure: "input_tokens",
        aggregation: "sum",
        unit: "tokens",
      },
      {
        title: "Output tokens",
        visualization: "stat",
        traceScope: "ai",
        measure: "output_tokens",
        aggregation: "sum",
        unit: "tokens",
      },
      {
        title: "AI request error rate",
        visualization: "stat",
        traceScope: "ai",
        measure: "error_rate",
      },
      {
        title: "Token usage by model",
        visualization: "time_series",
        traceScope: "ai",
        measure: "total_tokens",
        aggregation: "sum",
        groupBy: "model",
        unit: "tokens",
      },
      {
        title: "p95 latency by model",
        visualization: "time_series",
        traceScope: "ai",
        measure: "duration",
        aggregation: "p95",
        groupBy: "model",
      },
      {
        title: "Input/output token ratio",
        visualization: "table",
        traceScope: "ai",
        measure: "input_output_ratio",
        groupBy: "model",
      },
      {
        title: "Request error rate by model",
        visualization: "table",
        traceScope: "ai",
        measure: "error_rate",
        groupBy: "model",
      },
      {
        title: "Requests by provider",
        visualization: "bar",
        traceScope: "ai",
        groupBy: "provider",
      },
      {
        title: "Token usage by provider",
        visualization: "bar",
        traceScope: "ai",
        measure: "total_tokens",
        aggregation: "sum",
        groupBy: "provider",
        unit: "tokens",
      },
    ],
  },
  {
    id: "reliability",
    name: "Reliability & uptime",
    description:
      "Track request success, incidents, and current heartbeat health.",
    panels: [
      {
        title: "Successful request rate",
        visualization: "stat",
        traceScope: "server",
        measure: "success_rate",
      },
      {
        title: "Incidents opened",
        visualization: "stat",
        source: "incidents",
      },
      {
        title: "Currently missed heartbeats",
        visualization: "stat",
        source: "heartbeats",
        status: "missed",
      },
      {
        title: "Successful request rate over time",
        visualization: "time_series",
        traceScope: "server",
        measure: "success_rate",
      },
      {
        title: "Incidents opened over time",
        visualization: "time_series",
        source: "incidents",
      },
      {
        title: "Current heartbeat status",
        visualization: "table",
        source: "heartbeats",
        groupBy: "status",
      },
    ],
  },
] satisfies {
  id: string;
  name: string;
  description: string;
  panels: (Partial<DashboardPanel> &
    Pick<DashboardPanel, "title" | "visualization">)[];
}[];

const createDashboardFromTemplate = (
  template: (typeof dashboardTemplates)[number],
) => {
  const stats = template.panels.filter(
    (panel) => panel.visualization === "stat",
  );
  const charts = template.panels.filter(
    (panel) => panel.visualization !== "stat",
  );
  let nextStat = 0;
  let nextChart = 0;
  const panels: DashboardPanel[] = template.panels.map((panel) => {
    const statIndex = panel.visualization === "stat" ? nextStat++ : -1;
    const chartIndex = panel.visualization === "stat" ? -1 : nextChart++;
    return {
      ...createDashboardPanel([], panel.visualization),
      ...panel,
      x:
        statIndex >= 0
          ? statIndex * (24 / stats.length)
          : (chartIndex % 2) * 12,
      y:
        statIndex >= 0
          ? 0
          : (stats.length ? 3 : 0) + Math.floor(chartIndex / 2) * 7,
      w:
        statIndex >= 0
          ? 24 / stats.length
          : charts.length % 2 === 1 && chartIndex === charts.length - 1
            ? 24
            : 12,
      h: statIndex >= 0 ? 3 : 7,
    };
  });
  return {
    name: template.name,
    description: template.description,
    timeRange: "last_hour" as const,
    panels,
  };
};

export { dashboardTemplates, createDashboardFromTemplate };
