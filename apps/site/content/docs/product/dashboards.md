---
title: Custom dashboards
seoTitle: Build custom dashboards
description: How to build a dashboard in Orvo, with example panels, templates, data sources, and every panel setting.
updated: 2027-01-02
order: 6
previous: product/metrics
next: product/alerts
---

# Custom dashboards

**Dashboards** in the top-level sidebar brings traces, logs, metrics, incidents, and heartbeat status together on a 24-column grid. Start from an empty canvas, pick a built-in template, duplicate an existing dashboard, or open **Create with Scout**.

<figure>
  <img src="/docs/screenshots/product/dashboards-api-monitoring.webp" alt="Cartlane API monitoring dashboard showing request volume, error rate, p95 latency, and slowest endpoints" loading="lazy" />
  <figcaption>The API monitoring dashboard template displaying request volume, error rate, p95 latency, and endpoint tables.</figcaption>
</figure>

## What data it needs

Panels can query five sources: **Traces**, **Logs**, **Metrics**, **Incidents**, and **Heartbeat monitors (current)**. Inside the dashboard editor, open the **Requirements** tab to see the exact telemetry signals needed by the dashboard's current panels and copy an agent setup prompt with its manifest.

## Create a dashboard

Open **Dashboards** and use the split header button:

- **New dashboard:** Creates a blank draft titled `Untitled dashboard` in edit mode.
- **Create from template:** Choose one of eight pre-built layouts (all start on the `1h` time range):

| Template | Focus | Telemetry required |
| --- | --- | --- |
| **Application overview** | Traffic, errors, and p95 latency | HTTP `Server` traces (`kind = 2`). |
| **Service health** | Failing services and span volume | Application traces with `service.name`, duration, and status. |
| **Latency and performance** | p50/p95/p99 latency and slowest endpoints | HTTP `Server` traces with `http.route` and `service.name`. |
| **Log monitoring** | Log volume, error rate, severity, and recent events | OTLP logs with `severity_number`, `severity_text`, and `service.name`. |
| **Infrastructure monitoring** | CPU, memory, filesystem, and network I/O by host | Host metrics (`system.*` with `host.name` / `host.id`). |
| **API monitoring** | Endpoint traffic, p95 latency, HTTP status codes, and errors | HTTP `Server` traces with HTTP method, `http.route`, and status code. |
| **AI & LLM monitoring** | Token usage, error rates, latency, and providers by model | AI traces carrying `gen_ai.request.model`/`gen_ai.response.model`, `gen_ai.provider.name`, and `gen_ai.usage.*_tokens`. |
| **Reliability & uptime** | Successful request rate, incidents opened, and heartbeat status | HTTP `Server` traces, alert rules/incidents, and heartbeat monitors. |

- **Create with Scout:** Creates a blank draft and opens the [Scout](/docs/product/scout) rail connected to the live dashboard editor.
- **Duplicate:** Open `⋯` on any saved dashboard row to create an editable draft copy (`<name> (copy)`).

## Example panels

Each of these is one panel. The settings are in the **Details** tab when you select a panel in edit mode.

| To show | Panel | Settings |
| --- | --- | --- |
| Slowest endpoints | **Table** | **Traces**, **Duration**, `p95`, span scope **HTTP server requests**, grouped by **HTTP endpoint** |
| Error rate for each service | **Time series** | **Traces**, **Error rate**, grouped by **Service** |
| Which model uses the most tokens | **Bar chart** | **Traces**, **Total tokens**, span scope **AI model calls**, grouped by **Model** |
| CPU for each host | **Time series** | **Metrics**, `system.cpu.utilization`, `Average`, metric state `idle`, transform **Busy CPU from idle ratio**, grouped by **Host** |
| Errors by severity | **Bar chart** | **Logs**, **Log count**, grouped by **Severity** |
| Heartbeats by status | **Donut chart** | **Heartbeat monitors (current)**, **Count**, grouped by **Status** |

For a dashboard people will use during an incident, put the numbers that customers feel at the top (error rate, p95 latency, and traffic) and the systems behind them underneath.

## Panel types

Click **Add panel** (`+`) in the editor rail to choose from eight visualizations:

| Panel type | Default size | Best used for & rendering behavior |
| --- | --- | --- |
| **Time series** | `12 × 6` | Up to 8 series over 60 buckets; supports **Deployment markers** on `traces`, `metrics`, and `logs`. |
| **Stat** | `6 × 3` | Large tabular numbers (up to 8 series) with previous-period `%` trend comparison (except `heartbeats`). |
| **Table** | `12 × 6` | Two-column ranked table of up to 8 groups ordered by value descending. |
| **Bar chart** | `12 × 6` | Horizontal ranked bars for up to 8 categories (supports negative split baselines). |
| **Donut chart** | `12 × 6` | Share breakdown with center **Total**; requires additive non-negative values (`count`, `*_tokens`, or `metrics` `sum`/`rate_per_sec` with transform `None`). Overflow beyond 8 groups is combined into **Other**. |
| **Gauge** | `12 × 6` | Semicircular gauge against configurable **Gauge minimum** (`0`) and **Gauge maximum** (`100`). Arc turns amber at `70%–89.9%` and red at `≥90%`. |
| **Logs** | `12 × 6` | Compact stream of the **50** most recent matching log records (`Time`, `Severity`, `Service`, `Message`). |
| **Text** | `12 × 6` | Pre-wrapped markdown/plain notes up to `10,000` characters. |

## Configure a panel

Select any panel in edit mode to open **Details** in the left **Dashboard editor** rail:

| Setting | Options |
| --- | --- |
| **Data source** | **Traces**, **Logs**, **Metrics**, **Incidents**, or **Heartbeat monitors (current)** (snapshot only—available on **Stat**, **Table**, **Bar chart**, and **Donut chart**; locked to **Logs** on Logs panels). |
| **Measure** | **Traces:** Span count, Error rate, Duration, Input tokens, Output tokens, Total tokens, Input/output token ratio, Successful request rate. **Logs:** Log count, Error rate (`severity_number ≥ 17`). **Metrics:** Metric value (requires `Metric name`; use **Traces** instead of `$request.*` here). **Incidents / Heartbeats:** Count. |
| **Aggregation** | Shown for Trace Duration (`Average`, `Minimum`, `Maximum`, `p50`, `p95`, `p99`) and Metric Value (`Average`, `Minimum`, `Maximum`, `Sum`, `Counter rate per second` for monotonic counters). |
| **Metric state & transform** | For **Metrics**: optional **Metric state** (`attributes['state']`) and **Value transform** (`None`, `Ratio to percent`, or `Busy CPU from idle ratio`). |
| **Filters** | **Traces / Logs / Metrics:** `Service`, `Environment`. **Traces** also adds **Span scope** (`All spans`, `HTTP server requests`, `AI model calls`), `Model`, and `Provider`. **Incidents / Heartbeats:** `Status`. |
| **Group by** | Returns top **8** groups. **Traces:** `None`, `Service`, `Model`, `Provider`, `HTTP endpoint`, `HTTP status code`. **Logs:** `None`, `Service`, `Severity`. **Metrics:** `None`, `Service`, `Host`. **Incidents / Heartbeats:** `None`, `Status`. |
| **Display unit** | `Auto`, `Tokens`, `Milliseconds`, `Seconds`, `Percent`, `Bytes`, `Bytes per second` (must match the signal's dimension). |

## Edit, view, and organize

- **24-column grid:** Drag a panel's header to move it or drag the bottom-right corner to resize (minimum height `3` rows for Stat/Text, `6` for others; `w` from `4` to `24`; `h` up to `30`). With keyboard focus on a panel, press arrow keys to move, `Shift+Arrow` (or arrows on the resize handle) to resize, and `Escape` to cancel. Layouts stack into one column below `640px`.
- **Undo & Redo:** The editor keeps up to **50** undo/redo snapshots and warns before leaving with unsaved changes.
- **Time range & refresh:** Pick `30m`, `1h` (default), `4h`, `24h`, or `7d` from the header (dashboards do not support custom calendar ranges or Live mode). All panels query a single synchronized end timestamp. Panel responses cache for 10 seconds (except Text, Incidents, and Heartbeats); open `⋯ → Refresh data` to bypass the cache or toggle **Deployment markers**.
- **Pinning & limits:** Pin up to **5** saved dashboards per user per app to list them alphabetically under **Dashboards** in the sidebar. Each app supports up to **10** saved dashboards and **100** panels per dashboard (field limits: dashboard name `1–120`, description `0–500`, panel title `1–120`). Abandoned unsaved drafts are deleted after 24 hours.

## Build and inspect dashboards with Scout

Every dashboard detail page includes the header sparkle button (**Open Scout**), and **Create with Scout** starts a fresh draft with the rail open. While editing a dashboard, Scout uses live browser tools (`get_dashboard_editor`, `edit_dashboard`, `upsert_dashboard_panel`, `layout_dashboard`, `review_dashboard_layout`, `remove_dashboard_panel`, `preview_dashboard_panel`, `save_dashboard`) to build or rearrange panels directly in the grid. From general chat, Scout can also run `list_dashboards`, `get_dashboard`, and `query_dashboard_panel`. The external [MCP server](/docs/integrations/mcp) exposes read-only `list_dashboards`, `get_dashboard`, and `query_dashboard_panel`.

## Troubleshooting

- **"No data in this time range"** Widen the header preset (`4h` or `24h`), clear restrictive panel filters, or inspect the editor's **Requirements** tab to verify the required telemetry is arriving.
- **"Donut charts require additive values, such as counts or totals."** Switch to a count, token, or metric `Sum`/`Counter rate per second` measure with **Value transform** set to **None**, or pick **Bar chart** / **Table** instead.
- **"Heartbeat status is a current snapshot, not a time series."** Switch the panel visualization to **Stat**, **Table**, **Bar chart**, or **Donut chart**.
- **"Choose a display unit compatible with this signal."** / **"This metric has conflicting units."** Match the display unit to the underlying metric's unit, or standardize the metric unit across emitters.
- **"Limit of 10 dashboards reached."** / **"You can pin up to 5 dashboards per app."** Delete unused dashboards or unpin an existing one from its `⋯` menu.
- **"This dashboard changed or is no longer available. Reload before saving again."** Another tab or session saved a newer revision; reload before applying your edits.

## Next steps

- [Metrics](/docs/product/metrics): Explore raw OTLP and `$request.*` metrics before adding them to panels.
- [Logs](/docs/product/logs): Search full log payloads beyond the 50-row Logs panel.
- [Traces](/docs/product/traces): Open individual waterfalls behind dashboard latency spikes.
- [Scout](/docs/product/scout): Learn how live editors and approvals work across Orvo.
