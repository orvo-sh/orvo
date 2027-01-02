---
title: Alerts
seoTitle: Create metric alert rules
description: How to create alert rules in Orvo, with example conditions, filters, notification settings, and what happens when data is missing.
updated: 2027-01-02
order: 7
previous: product/dashboards
next: product/heartbeats
---

# Alerts

The **Alerts** page under **Monitoring → Alerts** evaluates metric thresholds every minute and opens an [Incident](/docs/product/incidents) when a rule breaches.

<figure>
  <img src="/docs/screenshots/product/alerts.webp" alt="Alerts rules list showing High checkout error rate in Triggered state alongside healthy and paused threshold rules" loading="lazy" />
  <figcaption>The Alerts list displaying rule status, metric conditions, evaluation windows, and destination counts.</figcaption>
</figure>

## What data it needs

Every alert rule evaluates a single numeric metric over a rolling window from one of two sources:

- **Derived request metrics (`traces`):** Computed automatically from `Server` (`kind = 2`) spans: `$request.count`, `$request.error_count`, `$request.error_rate` (`%`), and `$request.duration` (`ms`).
- **Ingested OTLP metrics (`POST /v1/metrics`):** Any `gauge`, `sum` (monotonic or non-monotonic), or explicit-bucket `histogram` metric whose type, unit, and monotonicity remain consistent across samples.

New apps come with two enabled default rules: **High error rate** (`$request.error_rate` average `> 5%` over `5` minutes) and **Slow requests** (`$request.duration` `p95` `> 1000 ms` over `15` minutes).

## Example rules

Use these as a starting point, then adjust the threshold to what's normal for your app. Look at the metric over the last week in [Metrics](/docs/product/metrics) first.

| To catch | Metric and measure | Condition | Filters |
| --- | --- | --- | --- |
| Failing requests | `$request.error_rate`, **Average** | `> 2%` over `5` minutes | `service.name`, `deployment.environment` |
| Slow requests | `$request.duration`, **95th percentile (p95)** | `> 1000 ms` over `10` minutes | `service.name` |
| Traffic that suddenly drops | `$request.count`, **Events per minute** | `<` your quietest normal minute, over `15` minutes | `deployment.environment` |
| A container running hot | `container.cpu.utilization`, **Average** | `> 85%` over `10` minutes | `container.name` |
| A server running out of CPU | `system.cpu.utilization`, **Average** | `< 10%` over `10` minutes | `state` is `idle`, and `host.name` |
| A server running out of memory | `system.memory.utilization`, **Average** | `> 90%` over `10` minutes | `state` is `used`, and `host.name` |

Host CPU and memory arrive as one series per `state`, so add the `state` filter. For CPU, alert when `idle` gets low. Host rules cover the whole app rather than each server, so add `host.name` too or a busy server can hide among quiet ones.

A rule for dropping traffic only fires while some requests still arrive. If traffic stops completely there is nothing to measure and the rule shows **No data**. Use a [Heartbeat](/docs/product/heartbeats) to find out when something stops altogether.

## Create an alert rule

Open **Monitoring → Alerts** and click **Create rule** (or open the split menu for **Create with Scout**). The editor has three tabs:

### Condition

| Field | Options & limits |
| --- | --- |
| **Name** | Required, `1–64` characters. |
| **Metric** | Any `$request.*` derived metric or ingested OTLP metric. Changing the metric resets existing **Filters**. |
| **Measure** | Aggregation valid for the metric type (for example `Average` on `$request.error_rate`, `95th percentile (p95)` on histograms, `Events per second` on monotonic sums, `Latest` on gauges). |
| **Comparator** | **Greater than** (`>`), **Greater than or equal to** (`≥`), **Less than** (`<`), or **Less than or equal to** (`≤`). |
| **Threshold** | Finite number (`0–100` for `$request.error_rate`; `≥ 0` for counts, monotonic sums, derived metrics, and utilization ratios). Utilization metrics with `unit = "1"` display and edit as `%`. |
| **Over** | Evaluation window in minutes: `1–1440` (default `5`). |
| **Repeat notification every** | Nullable re-notification interval in minutes: `1–10080` (up to 7 days, default `15`; leave blank to disable). |

### Filters

Scope the rule using **Only include** and **Exclude** lists (up to `50` values each):

- Built-in scopes: `service.name`, `deployment.environment` (with `deployment.environment.name` fallback), `scope.name`, plus `operation.name` (trace-derived metrics only) or `container.name` (ingested metrics only).
- Custom attributes: up to **20** attribute keys (combining resource and span/metric attributes, up to `50` include and `50` exclude values per key).

### Notifications

Attach up to **50** destinations configured in **Settings → Notification destinations**:

- **Email:** Up to `5` recipients per destination.
- **Slack:** Sends Block Kit messages with recent deployment context and interactive **Ask Scout**, **Resolve**, and **View in Orvo** buttons on open incidents.
- **Webhook:** HTTP `POST` JSON payload with up to `20` encrypted custom headers, a **5-second** timeout, and a required `2xx` status. Target URLs must resolve exclusively to public IP addresses; redirects (`3xx`) are rejected.

## Evaluation and incident lifecycle

- **Cadence:** Orvo evaluates enabled rules every **1 minute**, aligned to the start of the current minute (`windowEnd = floor(now, 1m)`).
- **Opening an incident:** When the condition matches, Orvo opens a `critical` [Incident](/docs/product/incidents) (enforcing at most one open incident per rule and entity) and queues notifications. If a deployment occurred in the preceding **2 hours**, Orvo includes it as context in email, Slack, and webhook payloads.
- **Per-container grouping:** Rules monitoring `container.cpu.utilization` evaluate and open incidents per container (`container_id` / `container_name`). All other metrics evaluate at app scope.
- **Auto-recovery:** When matching data returns within threshold, Orvo automatically resolves the open incident and sends a recovery notification.
- **Missing data:** If no matching samples arrive during the window, the rule enters **No data**. Orvo never opens or resolves an incident on missing data—existing open incidents remain open until matching telemetry confirms recovery.
- **Delivery retries:** Failed notifications retry at `1m`, `5m`, and `15m` (four total attempts) before being marked failed.
- **Managing rules:** Filter the Alerts list with **All**, **Open incidents**, **Healthy**, and **Disabled** tabs (`15` per page). Disabling or deleting a rule immediately resolves any open incidents it created. Unsaved unnamed drafts older than 24 hours are cleaned up automatically.

## Manage alerts from an assistant

- **Scout:** Use **Create with Scout** or click the sparkle button (**Open Scout**) inside any rule editor to connect [Scout](/docs/product/scout) to the live rule editor (`get_rule_editor`, `edit_rule_condition`, `edit_rule_filters`, `edit_rule_notifications`, `create_notification_destination`, `save_rule`). From general chat, Scout can also query `list_alert_rules`, `get_alert_rule`, and `get_alert_metric_options`, or create, update, enable/disable, and delete rules with your approval.
- **MCP:** The external [MCP server](/docs/integrations/mcp) exposes read-only `list_alert_rules` and `get_alert_rule`.

## Troubleshooting

- **"No matching gauge data was available at the last evaluation..."** No matching points fell inside the evaluation window. Orvo leaves existing incidents open and waits for matching telemetry before resolving or firing.
- **"Metric not found or its type and unit are inconsistent."** Samples for the selected metric were ingested with conflicting types, units, or monotonicity flags.
- **"Histogram bucket boundaries differ across matching series. Narrow the scope."** Narrow **Filters** to one service or environment so all matched histogram series share the same explicit bucket bounds.
- **"Save the draft rule before enabling it."** Click **Save rule** on a newly created draft before toggling it on.
- **"Webhook redirects are not supported. Use the final URL."** Update the webhook destination URL to the final HTTPS endpoint (returning `2xx` within 5 seconds on a public IP).

## Next steps

- [Incidents](/docs/product/incidents): Inspect timelines, resolve or dismiss active incidents, and jump to telemetry.
- [Metrics](/docs/product/metrics): Preview metric values and aggregations before creating rules.
- [Create useful alerts](/docs/guides/create-useful-alerts): Pick thresholds that catch customer-facing regressions.
- [Reduce noisy alerts](/docs/guides/reduce-noisy-alerts): Tune windows, scope filters, and re-notification intervals.
