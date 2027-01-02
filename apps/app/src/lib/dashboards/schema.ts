import { z } from "zod";
import { isAdditivePanel } from "./presentation";

const dashboardLimit = 10;
const dashboardPinLimit = 5;

const dashboardTimeRanges = [
  "last_30_minutes",
  "last_hour",
  "last_4_hours",
  "last_24_hours",
  "last_7_days",
] as const;
const dashboardPanelSchema = z
  .object({
    id: z.string().min(1).max(100),
    title: z.string().trim().min(1).max(120),
    visualization: z.enum([
      "time_series",
      "stat",
      "table",
      "bar",
      "donut",
      "gauge",
      "logs",
      "text",
    ]),
    x: z.number().int().min(0).max(23),
    y: z.number().int().min(0).max(10000),
    w: z.number().int().min(4).max(24),
    h: z.number().int().min(3).max(30),
    source: z.enum(["traces", "logs", "metrics", "incidents", "heartbeats"]),
    measure: z.enum([
      "count",
      "error_rate",
      "duration",
      "value",
      "input_tokens",
      "output_tokens",
      "total_tokens",
      "input_output_ratio",
      "success_rate",
    ]),
    aggregation: z.enum([
      "avg",
      "min",
      "max",
      "p50",
      "p95",
      "p99",
      "sum",
      "rate_per_sec",
    ]),
    metricName: z.string().trim().max(255),
    service: z.string().trim().max(255),
    environment: z.string().trim().max(255),
    groupBy: z.enum([
      "none",
      "service",
      "host",
      "model",
      "provider",
      "endpoint",
      "http_status",
      "severity",
      "status",
    ]),
    traceScope: z.enum(["all", "server", "ai"]).optional(),
    metricState: z.string().trim().max(255).optional(),
    metricTransform: z.enum(["none", "percent", "cpu_busy"]).optional(),
    status: z
      .enum([
        "open",
        "resolved",
        "dismissed",
        "healthy",
        "grace",
        "missed",
        "never_received",
        "paused",
      ])
      .optional(),
    model: z.string().trim().max(255).optional(),
    provider: z.string().trim().max(255).optional(),
    unit: z.enum(["auto", "ms", "%", "bytes", "s", "tokens", "bytes/s"]),
    text: z.string().max(10000),
    gaugeMin: z.number().finite().optional(),
    gaugeMax: z.number().finite().optional(),
  })
  .refine(
    (panel) => panel.visualization !== "donut" || isAdditivePanel(panel),
    {
      message:
        "Donut charts require additive values, such as counts or totals.",
      path: ["visualization"],
    },
  )
  .refine(
    (panel) =>
      panel.visualization === "text" ||
      (panel.groupBy === "endpoint" ||
      panel.groupBy === "http_status" ||
      panel.groupBy === "model" ||
      panel.groupBy === "provider"
        ? panel.source === "traces"
        : panel.groupBy === "severity"
          ? panel.source === "logs"
          : panel.groupBy === "host"
            ? panel.source === "metrics"
            : panel.groupBy === "status"
              ? ["incidents", "heartbeats"].includes(panel.source)
              : true),
    {
      message: "Choose a grouping supported by this data source.",
      path: ["groupBy"],
    },
  )
  .refine(
    (panel) =>
      panel.source !== "heartbeats" ||
      ["stat", "table", "bar", "donut", "text"].includes(panel.visualization),
    {
      message: "Heartbeat status is a current snapshot, not a time series.",
      path: ["visualization"],
    },
  )
  .refine(
    (panel) =>
      panel.aggregation !== "rate_per_sec" || panel.source === "metrics",
    {
      message:
        "Counter rate per second is only available for metrics. Set the source to metrics or choose another aggregation.",
      path: ["aggregation"],
    },
  )
  .refine(
    (panel) =>
      panel.aggregation !== "rate_per_sec" ||
      !["percent", "cpu_busy"].includes(panel.metricTransform ?? "none"),
    {
      message:
        "Counter rate per second can't be combined with a percent or busy CPU transform. Set the value transform to none or choose another aggregation.",
      path: ["aggregation"],
    },
  )
  .refine((panel) => panel.x + panel.w <= 24, {
    message: "Panel extends outside the grid.",
    path: ["w"],
  })
  .refine((panel) => (panel.gaugeMax ?? 100) > (panel.gaugeMin ?? 0), {
    message: "Gauge maximum must be greater than its minimum.",
    path: ["gaugeMax"],
  })
  .refine(
    (panel) =>
      panel.visualization === "text" ||
      (panel.visualization === "logs"
        ? panel.source === "logs"
        : panel.source === "traces"
          ? [
              "count",
              "error_rate",
              "duration",
              "input_tokens",
              "output_tokens",
              "total_tokens",
              "input_output_ratio",
              "success_rate",
            ].includes(panel.measure)
          : panel.source === "logs"
            ? ["count", "error_rate"].includes(panel.measure)
            : panel.source === "metrics"
              ? panel.measure === "value" && panel.metricName.length > 0
              : panel.measure === "count" &&
                ["none", "status"].includes(panel.groupBy)),
    {
      message: "Choose a valid signal for this visualization.",
      path: ["measure"],
    },
  );

const dashboardDefinitionSchema = z.object({
  name: z.string().trim().min(1, "Enter a dashboard name.").max(120),
  description: z.string().trim().max(500).default(""),
  timeRange: z.enum(dashboardTimeRanges).default("last_hour"),
  panels: z
    .array(dashboardPanelSchema)
    .max(100)
    .superRefine((panels, ctx) => {
      if (new Set(panels.map((p) => p.id)).size !== panels.length)
        ctx.addIssue({ code: "custom", message: "Panel IDs must be unique." });
      for (let i = 0; i < panels.length; i++)
        for (let j = i + 1; j < panels.length; j++) {
          const a = panels[i],
            b = panels[j];
          if (
            a.x < b.x + b.w &&
            a.x + a.w > b.x &&
            a.y < b.y + b.h &&
            a.y + a.h > b.y
          ) {
            ctx.addIssue({ code: "custom", message: "Panels cannot overlap." });
            return;
          }
        }
    }),
});

const getDashboardDefinitionFingerprint = (
  input: z.input<typeof dashboardDefinitionSchema>,
) => {
  const parsed = dashboardDefinitionSchema.safeParse(input);
  return JSON.stringify(parsed.success ? parsed.data : input);
};

type DashboardPanel = z.infer<typeof dashboardPanelSchema>;
export {
  dashboardLimit,
  dashboardPinLimit,
  dashboardTimeRanges,
  dashboardPanelSchema,
  dashboardDefinitionSchema,
  getDashboardDefinitionFingerprint,
  type DashboardPanel,
};
