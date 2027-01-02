---
title: Logs
seoTitle: Search and filter logs
description: How to search logs in Orvo, with example filters, every operator and attribute, and the links from a log to its trace.
updated: 2027-01-02
order: 2
previous: product/overview
next: product/traces
---

# Logs

The **Logs** page under **Telemetry → Logs** shows log volume by severity and a filterable table of log records in the selected time range. Filter on message text or attributes, click a bar in the histogram to zoom into a spike, open a record to inspect its full payload, and follow its trace link into [Traces](/docs/product/traces).

## Common searches

Open **Filter and search logs** and add these one condition at a time. Conditions are joined with `AND`. Replace the service names and values with your own.

| To find | Filters |
| --- | --- |
| Errors from one service in production | `service = checkout-api`, `environment = production`, `status = ERROR` |
| A message when you only remember part of it | `message contains timeout` |
| Everything one request logged | `trace.id = <trace ID>` |
| Logs from a single release | `resource.service.version = v2.14.3` |
| Everything about one order or customer | `attribute.order.id = ord_9f2c` |
| Errors without the noisy service | `status = ERROR`, `service ≠ image-worker` |

`status` matches the severity text your logger sends, so `ERROR` and `error` are different values. Pick one from the suggestions to get the right one. The attribute examples work when your logs carry those keys. [Attributes](/docs/concepts/attributes) covers which ones are worth adding.

## What data it needs

Orvo ingests logs over OTLP HTTP at `POST /v1/logs` (`application/x-protobuf` or `application/json`, optional `gzip`, up to 10 MiB per request, returning `200 OK`).

The Logs UI reads these OpenTelemetry fields:

- `service.name` resource attribute for the **Service** column and `service` filter.
- `deployment.environment.name` resource attribute (falling back to `deployment.environment`) for the `environment` filter and detail **Meta**.
- `SeverityNumber` (primary: `≥21` fatal, `≥17` error, `≥13` warn, `≥9` info, `≥5` debug, `≥1` trace) and `SeverityText` (fallback and histogram bucketing) for the **Severity** column and volume chart.
- `Body` for the **Message** column. JSON object bodies and embedded `{...}` JSON snippets are automatically parsed and flattened into inline chips.
- `TraceId` and `SpanId` for `trace.id` / `span.id` filters and the clickable **Trace** link in detail **Meta**.
- `Scope.Name`, `Scope.Version`, and log, resource, and scope attributes for detail cards and dynamic filters.

## The log list

The default time range is **Last 24 hours** (`last_24_hours`). Choose from nine presets (**Last 30 minutes**, **Last hour**, **Last 4 hours**, **Today**, **Last 24 hours**, **Last 3 days**, **Last 7 days**, **Last 2 weeks**, **Last month**) or set a custom **Start** and **End** range on desktop.

Above the table, the severity volume histogram (visible on viewports `768px` and wider) stacks counts for **error** (`error` + `fatal`), **warning**, **info**, and **debug/trace** across 24 to 120 auto-sized time buckets. Hover any bar for per-severity counts, or click (or press `Enter` / `Space` on) a non-empty bar to zoom the time range to that bucket.

<figure>
  <img src="/docs/screenshots/product/logs-explore.webp" alt="Logs explorer showing the severity volume histogram and Checkout and Payment failure records" loading="lazy" />
  <figcaption>The Logs explorer with its severity volume histogram, filter toolbar, and inline attribute chips.</figcaption>
</figure>

The table displays four columns: **Time** (formatted adaptively in your browser's local timezone), **Severity**, **Service** (hidden below `1024px`), and **Message**. Each row renders up to 5 inline attribute chips below the message (parsed JSON body keys, log attributes, `resource.*`, and `scope.*`), collapsing any extras under a `+N` hover badge. Noisy SDK, process, OS, host, container, and Kubernetes resource keys are hidden from row chips so application fields stay readable, while remaining visible in the detail drawer.

- **Sort:** Sort by **Timestamp** (default), **Severity**, or **Service** in **Desc** (default) or **Asc** order. Time-bucket divider headers appear when sorted by **Timestamp**.
- **Pagination:** Scrolling within 160 px of the bottom loads the next **250** rows automatically (API maximum is 500 per request).
- **Live mode:** Toggle **Live mode** in the header to poll every **4 seconds**, or click **Refresh data** to reload manually. **Live mode** is disabled while a custom date/time range is active.
- **Shareable URLs:** Time range (`preset` or `start`/`end`), `sort`, `order`, `filter`, `live=true`, and the selected `log=<id>` are persisted in the URL. Deep-linking `?log=<id>` loads that record directly even if it falls outside the initial 250-row page.

## Filter logs

Click **Filter and search logs** to build `AND`-joined clauses in three stages: **attribute → operator → value**. Up to **50** filter conditions are supported per query. Value suggestions appear after 150 ms (up to 10 values; skipped for `contains` and `does not contain` where you type a substring and press `Enter`). Use `ArrowUp`/`ArrowDown` to move through suggestions, `Enter` to select or commit, `Backspace` on an empty input to step back or remove the last chip, and `Escape` to cancel the current draft.

### Supported operators

| Operator | Chip symbol | Behavior |
| --- | --- | --- |
| `equals` | `=` | Exact string match. |
| `not equals` | `≠` | Excludes exact matches. |
| `contains` | `contains` | Case-insensitive UTF-8 substring match. |
| `does not contain` | `not contains` | Excludes case-insensitive substring matches. |
| `is any of` | `IN` | Multi-value exact match (`value1 \| value2`). |
| `is not any of` | `NOT IN` | Multi-value exclusion. |

### Filter attributes

| Attribute key | Matches |
| --- | --- |
| `message` | Log `Body` text. |
| `status` | Log `SeverityText`. |
| `service` | `service.name` resource attribute. |
| `environment` | `deployment.environment.name` (or fallback `deployment.environment`). |
| `trace.id` | Raw 32-character hex OpenTelemetry `TraceId`. |
| `span.id` | Raw 16-character hex OpenTelemetry `SpanId`. |
| `scope.name` | Instrumentation scope name. |
| `scope.version` | Instrumentation scope version. |
| `ingestion_key_id` | Ingestion key ID that sent the log. |
| `attribute.<key>` | Any key in `log_attributes`, plus flattened nested JSON paths (`attribute.<key>.<nested.path>`). |
| `resource.<key>` | Any key in `resource_attributes`. |
| `scope.<key>` | Any key in `scope_attributes`. |

:::info
Dynamic attribute filters (`attribute.*`, `resource.*`, `scope.*`) require that attribute key to exist on the log record. Using `not equals` on a dynamic attribute excludes logs where the key is absent as well as logs with the excluded value.
:::

## Inspect a log record

Click any row (or press `Enter` / `Space`) to open its detail panel on the right. Use `ArrowUp` and `ArrowDown` to step through loaded rows, and press `Escape` (or click the selected row again) to close the panel.

<figure>
  <img src="/docs/screenshots/product/logs-record.webp" alt="Log detail panel open on a payment timeout error showing Meta, Trace link, and Log attributes" loading="lazy" />
  <figcaption>The log detail drawer with Message copy action, Meta fields, Trace link, and structured attributes.</figcaption>
</figure>

The drawer shows five cards:

- **Message:** Full log body (or `(empty body)` if blank) with a **Copy** button in the header.
- **Meta:** **Severity**, **Environment**, **Scope**, **Observed at** (when distinct from timestamp), **Received at**, **Expires at**, and **Trace**.
- **Log attributes**, **Resource attributes**, and **Scope attributes:** Key-value pairs for the record; JSON attribute values show a formatted hover preview.

To jump from a log to its distributed trace, click the **Trace** link in **Meta**. That link appears whenever the log carries a `trace_id` and matching spans exist in Orvo.

## Query logs from an assistant

- **Scout:** Selecting a log record reveals the sparkle button (**Open Scout**) in the page header, passing the selected log's ID, message preview, `serviceName`, and `severity` directly to [Scout](/docs/product/scout).
- **Scout & MCP tools:** Both [Scout](/docs/product/scout) and the read-only [MCP server](/docs/integrations/mcp) expose:
  - `search_logs`: query logs by `time`, `activeFilters` (up to 50), `sortBy`, `sortOrder`, `cursor`, and `limit` (1–25, default 20).
  - `get_log`: load one log record by `id` with its log, resource, and scope attributes.

## Troubleshooting

- **"No logs to display."** Orvo has no logs matching the selected time window and filters. Widen the time range, clear active filter chips, or verify your OpenTelemetry log bridge is exporting to `POST /v1/logs` (writing to `stdout` alone does not send logs without a collector or SDK log bridge).
- **No `Trace` link in Meta.** Either the log was emitted outside an active span (empty `trace_id`), or the trace's spans were sampled out, expired past [Retention](/docs/concepts/retention), or have not been ingested yet. You can still filter Logs by `trace.id` when `trace_id` is recorded on the log.
- **`Live mode` is disabled.** A custom date/time range is active—including after clicking a bar in the volume histogram. Switch back to a time preset such as **Last 24 hours** to re-enable **Live mode**.
- **"This filter operator is not supported for logs."** Numeric comparison operators (`>`, `≥`, `<`, `≤`) apply to [Traces](/docs/product/traces) (`trace.duration` and `trace.span_count`), not Logs.
- **Dynamic `not equals` hides records without that key.** Dynamic attribute filters check that the key is present on the record before testing the value.

## Next steps

- [Traces](/docs/product/traces): Inspect span waterfalls and timings for linked requests.
- [Service map](/docs/product/service-map): See service dependencies, databases, and error hotspots.
- [Attributes](/docs/concepts/attributes): Structure log attributes for clean chips and filters.
- [Find the root cause of an error](/docs/guides/find-the-root-cause-of-an-error): Correlate logs, traces, and deployments during an error spike.
