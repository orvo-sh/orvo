import type { DashboardPanel } from "./schema";

const isAdditivePanel = (panel: {
  source: string;
  measure: string;
  aggregation: string;
  metricTransform?: string;
}): boolean =>
  panel.measure === "count" ||
  panel.measure.endsWith("_tokens") ||
  (panel.source === "metrics" &&
    ["sum", "rate_per_sec"].includes(panel.aggregation) &&
    !["percent", "cpu_busy"].includes(panel.metricTransform ?? "none"));

const panelVisualizations = [
  { value: "time_series", label: "Time series" },
  { value: "stat", label: "Stat" },
  { value: "table", label: "Table" },
  { value: "bar", label: "Bar chart" },
  { value: "donut", label: "Donut chart" },
  { value: "gauge", label: "Gauge" },
  { value: "logs", label: "Logs" },
  { value: "text", label: "Text" },
] as const;
const getPanelVisualizations = (
  panel: Pick<
    DashboardPanel,
    "source" | "measure" | "aggregation" | "metricTransform"
  >,
) =>
  panelVisualizations.filter(
    ({ value }) =>
      !(
        panel.source === "heartbeats" &&
        ["time_series", "gauge", "logs"].includes(value)
      ) &&
      !(panel.source === "incidents" && value === "logs") &&
      !(value === "donut" && !isAdditivePanel(panel)),
  );
const getPanelMinHeight = (visualization: DashboardPanel["visualization"]) =>
  visualization === "stat" || visualization === "text" ? 3 : 6;
const getPanelMeasureLabel = (panel: DashboardPanel) =>
  panel.source === "heartbeats"
    ? "Monitors"
    : panel.source === "incidents"
      ? "Incidents opened"
      : panel.measure === "duration"
        ? `${panel.aggregation === "avg" ? "Average" : panel.aggregation} latency`
        : panel.measure === "value"
          ? `${panel.aggregation === "avg" ? "Average" : panel.aggregation === "rate_per_sec" ? "Rate per second" : panel.aggregation} · ${panel.metricName}`
          : ({
              count:
                panel.source === "logs"
                  ? "Log count"
                  : panel.traceScope === "server"
                    ? "Requests"
                    : "Span count",
              error_rate: "Error rate",
              success_rate: "Success rate",
              input_tokens: "Input tokens",
              output_tokens: "Output tokens",
              total_tokens: "Total tokens",
              input_output_ratio: "Input/output ratio",
            }[panel.measure] ?? panel.measure);
const getPanelSeriesColor = (
  name: string,
  groupBy: DashboardPanel["groupBy"],
) => {
  const key = name.toLowerCase();
  if (groupBy === "status" || groupBy === "severity") {
    if (["error", "fatal", "missed", "open"].includes(key))
      return "var(--color-destructive)";
    if (["warn", "grace", "running late"].includes(key))
      return "var(--color-amber-600)";
    if (["healthy", "resolved"].includes(key)) return "var(--color-green-600)";
    return "var(--color-muted-foreground)";
  }
  if (groupBy === "http_status") {
    if (name.startsWith("5")) return "var(--color-destructive)";
    if (name.startsWith("4")) return "var(--color-amber-600)";
    if (name.startsWith("2")) return "var(--color-green-600)";
    return "var(--color-muted-foreground)";
  }
  if (name === "All") return "var(--color-primary)";
  return "var(--color-primary)";
};

// Assign the complete set together so hash collisions cannot hide series.
const getPanelSeriesColors = (
  names: string[],
  groupBy: DashboardPanel["groupBy"],
) => {
  if (["status", "severity", "http_status"].includes(groupBy))
    return names.map((name) => getPanelSeriesColor(name, groupBy));
  if (names.length === 1) return ["var(--color-primary)"];
  const palette = [
    "var(--color-primary)",
    "var(--dashboard-series-teal)",
    "var(--dashboard-series-amber)",
    "var(--dashboard-series-violet)",
    "var(--dashboard-series-rose)",
    "var(--dashboard-series-cyan)",
    "var(--dashboard-series-lime)",
    "var(--dashboard-series-orange)",
  ];
  const assigned = new Map<string, string>();
  const used = new Set<number>();
  for (const name of [...new Set(names)].sort()) {
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    let index = hash % palette.length;
    while (used.has(index) && used.size < palette.length)
      index = (index + 1) % palette.length;
    assigned.set(name, palette[index]!);
    used.add(index);
  }
  return names.map((name) => assigned.get(name)!);
};

const getPanelTrendDirection = (
  panel: DashboardPanel,
  series = "All",
): "higher" | "lower" | "neutral" => {
  if (["duration", "error_rate"].includes(panel.measure)) return "lower";
  if (panel.measure === "success_rate") return "higher";
  if (
    panel.source === "incidents" &&
    (!panel.status || panel.status === "open")
  )
    return "lower";
  if (panel.source === "heartbeats") {
    const status = (panel.status ?? series).toLowerCase();
    if (["missed", "grace", "running late"].includes(status)) return "lower";
    if (status === "healthy") return "higher";
  }
  if (panel.source === "metrics") {
    if (
      /(?:^|[._])(?:duration|latency|error_rate)(?:$|[._])/.test(
        panel.metricName,
      )
    )
      return "lower";
    if (/(?:^|[._])success_rate(?:$|[._])/.test(panel.metricName))
      return "higher";
  }
  return "neutral";
};

export {
  getPanelTrendDirection,
  isAdditivePanel,
  panelVisualizations,
  getPanelVisualizations,
  getPanelMinHeight,
  getPanelMeasureLabel,
  getPanelSeriesColor,
  getPanelSeriesColors,
};
