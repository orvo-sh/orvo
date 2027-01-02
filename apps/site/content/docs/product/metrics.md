---
title: Metrics
seoTitle: Explore metrics and aggregations
description: How to query metrics in Orvo, which aggregation answers which question, and how to overlay deployments on a chart.
updated: 2027-01-02
order: 5
previous: product/service-map
next: product/dashboards
---

# Metrics

The **Metrics** explorer under **Telemetry → Metrics** lets you search numeric time series, switch aggregations, compare services, and overlay recent deployments.

<figure>
  <img src="/docs/screenshots/product/metrics.webp" alt="Metrics explorer showing the metric catalog sidebar, $request.duration p95 summary cards, per-service time-series chart, and deployment markers" loading="lazy" />
  <figcaption>The Metrics explorer comparing p95 request duration across services with the Deploys overlay active.</figcaption>
</figure>

## Common questions

| To answer | Metric | Aggregation |
| --- | --- | --- |
| Are requests getting slower? | `$request.duration` | **95th percentile (p95)** |
| Is a typical request slower, or only the worst ones? | `$request.duration` | Compare **Median (p50)** with **99th percentile (p99)** |
| What share of requests fail? | `$request.error_rate` | **Average** |
| How much traffic is each service handling? | `$request.count` | **Events per minute** |
| How fast is a counter of mine growing? | Your monotonic `sum` | **Events per second** |
| How deep is a queue right now? | Your `gauge` | **Latest** |

If p50 is steady while p99 climbs, a small group of requests is slow. Filter [Traces](/docs/product/traces) by `trace.duration` to find them. If both climb together, something every request depends on has changed, so turn on the **Deploys** overlay and look at the [Service map](/docs/product/service-map).

The `$request.*` metrics come from your traces, so you don't need to send any metrics to use them.

## What data it needs

Orvo populates **Metrics** from two sources:

1. **OTLP metrics (`POST /v1/metrics`):** Supports `Sum` (monotonic or non-monotonic, `delta` or `cumulative` temporality), `Gauge`, and explicit-bucket `Histogram` metrics (including exemplars). `ExponentialHistogram` and `Summary` metric types are currently ignored at ingest.
2. **Trace-derived request metrics:** Orvo automatically computes four built-in metrics from `Server` (`kind = 2`) spans ingested via `POST /v1/traces`:
   - `$request.count` (`sum`, `{request}`)
   - `$request.error_count` (`sum`, `{error}`)
   - `$request.error_rate` (`gauge`, `%`)
   - `$request.duration` (`histogram`, `ms`)

Orvo reads `service.name` and `deployment.environment.name` (falling back to `deployment.environment`) on every metric sample, plus `host.id`/`host.name`/`host.arch`/`os.type` and `container.id`/`container.name`/`container.image.name`. Metrics prefixed with `system.` are classified as `host`, `container.` as `container`, and all others as `application`.

## Explore metrics

The left catalog lists up to **100** metrics sorted alphabetically and updates as you type into **Search metrics** (250 ms debounce, matching metric names and descriptions). Selecting a metric loads its detail view on the right:

- **Time range:** Defaults to **Last hour** (`last_hour`), with the nine standard presets (**Last 30 minutes** through **Last month**) and custom **Start**/**End** selection on desktop.
- **Live mode:** Toggle **Live mode** (`live=1`) to poll every **2 seconds**, or click **Refresh data**. On custom ranges, Live mode extends the end timestamp to the current time on each tick.
- **Summary cards:** **Value in range** (single-bucket aggregate across the full window), **Points in range** (total point count and active aggregation), **Services** (distinct `service.name` count), and **Last point** (most recent timestamp and distinct environments).
- **Time-series chart:** Renders 24 to 120 auto-sized time buckets **grouped by service**, showing up to **8** series ordered by point count. Utilization ratios with `unit = "1"` whose names end in `.utilization` or `.usage_ratio` are automatically scaled and displayed as `%`.
- **Shareable URLs:** Time range (`preset` or `start`/`end`), search query (`q`), `live=1`, and selected aggregation (`show`) are stored in the URL.

:::info
The Metrics explorer always groups time series by `service.name`. To filter by environment or container, group by `host` or `environment`, or plot multiple metrics together, use [Custom dashboards](/docs/product/dashboards), [Alerts](/docs/product/alerts), [Scout](/docs/product/scout), or [MCP](/docs/integrations/mcp).
:::

## Supported aggregations

When multiple aggregations apply to a metric, the **Aggregation** selector appears above the summary cards (hidden when only one option is valid):

| Metric kind | Available aggregations (UI label) | Default |
| --- | --- | --- |
| `$request.count` / `$request.error_count` | `Total` (`total`), `Events per second` (`rate_per_sec`), `Events per minute` (`rate_per_min`) | `Total` |
| `$request.error_rate` | `Average` (`avg`) | `Average` |
| `$request.duration` | `Median (p50)`, `95th percentile (p95)`, `99th percentile (p99)`, `Average`, `Lowest`, `Highest`, `Count` | `95th percentile (p95)` |
| Ingested `histogram` | `Median (p50)`, `95th percentile (p95)`, `99th percentile (p99)`, `Average`, `Count` | `95th percentile (p95)` |
| Ingested monotonic `sum` | `New events` (`increase`), `Events per second` (`rate_per_sec`), `Events per minute` (`rate_per_min`), `Total` (`total`) | `Events per second` |
| Ingested `gauge` or non-monotonic `sum` | `Latest` (`current`), `Average` (`avg`), `Lowest` (`min`), `Highest` (`max`) | `Latest` |

Monotonic sums handle both `delta` and `cumulative` temporality (including counter resets), and histograms linearly interpolate quantiles across explicit bucket boundaries.

## Deployment markers

When [Deployments](/docs/product/deployments) fall inside the selected time range, a **Deploys (`N`)** button appears next to the aggregation picker. Toggling it overlays vertical release lines and pins across the chart (persisted in your browser preference across Home, Dashboards, and Metrics). Pins within 20 px cluster together using the highest-priority status color (`failed` > `rolled_back` > `in_progress` > `success`). Hover or focus a pin to inspect version, service, environment, author, and commit message, or click through to the deployment detail page.

## Query metrics from an assistant

- **Scout:** When a metric is selected, the sparkle button (**Open Scout**) appears in the header and passes `metricName` to [Scout](/docs/product/scout).
- **Scout & MCP tools:** Both [Scout](/docs/product/scout) and the [MCP server](/docs/integrations/mcp) expose `query_metrics`, which discovers up to 20 catalog metrics or queries up to 8 series across 10–60 buckets with `aggregation`, `groupBy` (`none`, `metric`, `service`, `environment`), and `services`, `environments`, `containers`, and `entityKinds` (`application` / `container`) filters.

## Troubleshooting

- **"No metrics were found for this time range yet."** No OTLP metrics or `Server` spans arrived in the selected window. Widen the range, verify your OTLP metrics exporter, and ensure you are not exporting only `ExponentialHistogram` or `Summary` instruments.
- **"No metrics match this search yet."** The catalog lists the first 100 metrics alphabetically; refine or clear **Search metrics**.
- **"This metric could not be found for the selected time range."** / **"No metric points match these filters."** Widen the time range—the metric had no points recorded in this window.
- **"Metric not found or its type and unit are inconsistent."** Samples for the same metric name arrived with conflicting `metric_type`, `metric_unit`, or `is_monotonic` metadata. Standardize the instrument definition across emitters.
- **"Histogram bucket boundaries differ across matching series. Narrow the scope."** Different services or SDK versions exported different `histogram_explicit_bounds` under one metric name. Query or alert on a narrower service/environment scope, or align bucket definitions.

## Next steps

- [Custom dashboards](/docs/product/dashboards): Combine metrics, traces, logs, and incidents in one view.
- [Alerts](/docs/product/alerts): Create threshold alerts on OTLP metrics or `$request.*` signals.
- [Hosts](/docs/product/hosts): View `system.*` CPU, memory, disk, and load metrics per Linux server.
- [Deployments](/docs/product/deployments): Record CI/CD releases so deployment pins appear on metric charts.
