---
title: Product overview
seoTitle: 'Product overview: telemetry and monitoring'
description: Navigate Orvo's workspace, telemetry explorers, monitoring tools, and shared controls.
updated: 2027-01-02
order: 1
previous: concepts/incidents
next: product/logs
---

# Product overview

Orvo organizes every app around three sidebar sections—a top-level workspace group, **Telemetry**, and **Monitoring**—plus **Find** (`F`) for keyboard navigation across pages, records, and natural-language queries.

## Sidebar map

| Section    | Area                                     | Powered by                                               | Primary use                                                                                           | Scout / MCP                                                                                           |
| ---------- | ---------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Workspace  | **Home**                                 | Traces, incidents, deployments, your Scout conversations | Ask Scout, follow up to 3 open incidents, resume conversations, and review error rate and p95 latency | Scout composer, conversation history · MCP `get_app_overview`                                         |
| Workspace  | [Dashboards](/docs/product/dashboards)   | Traces, logs, metrics, incidents, heartbeats             | Custom and template multi-panel views; pinned dashboards appear alphabetically below                  | **Create with Scout**, header **Open Scout** + live editor · MCP `list_dashboards`, `get_dashboard`, `query_dashboard_panel`                                          |
| Workspace  | [Incidents](/docs/product/incidents)     | Alerts and heartbeats                                    | Follow, resolve, or dismiss active problems and jump to telemetry                                     | Header **Open Scout** · MCP `list_incidents`, `get_incident`                                          |
| Workspace  | [Service map](/docs/product/service-map) | OTLP traces                                              | Dependency graph of services, databases, queues, and external APIs                                    | Scout & MCP `get_service_graph`                                                                       |
| Telemetry  | [Logs](/docs/product/logs)               | OTLP logs                                                | Volume histogram, structured filtering, and trace-linked log details                                  | Header **Open Scout** (on selected log) · MCP `search_logs`, `get_log`                                |
| Telemetry  | [Traces](/docs/product/traces)           | OTLP traces                                              | Request/job list, span waterfall, attributes, events, and links                                       | Header **Open Scout** (on trace detail) · MCP `search_traces`, `get_trace`                            |
| Telemetry  | [Metrics](/docs/product/metrics)         | OTLP metrics + `$request.*` spans                        | Numeric time series, aggregations, and deployment markers                                             | Header **Open Scout** (on selected metric) · MCP `query_metrics`                                      |
| Monitoring | [Hosts](/docs/product/hosts)             | Orvo Agent (`host_metrics`)                              | Linux server CPU, memory, disk, load, and reporting status                                            | MCP `list_hosts`, `get_host`                                                          |
| Monitoring | [Heartbeats](/docs/product/heartbeats)   | HTTP `GET`/`POST` check-ins                              | Cron jobs, workers, and scheduled task monitoring                                                     | Header **Open Scout** · MCP `list_heartbeat_monitors`, `get_heartbeat_monitor`, `get_heartbeat_check_in_history`                        |
| Monitoring | [Deployments](/docs/product/deployments) | GitHub Action or `POST /v1/deployments`                  | Release history, before/after comparison, and chart pins                                              | Header **Open Scout** · Scout & MCP `list_deployments`, `get_deployment_impact`                             |
| Monitoring | [Alerts](/docs/product/alerts)           | OTLP metrics + `$request.*` spans                        | Threshold rules over rolling windows with email, Slack, and webhook delivery                          | **Create with Scout**, header **Open Scout** + live editor · MCP `list_alert_rules`, `get_alert_rule` |

## Home

Home combines the app health summary with [Scout](/docs/product/scout). Send a question or attachment, choose a suggestion based on current incidents, deployments, and traces, or resume one of your three most recent conversations. The **Conversations** button opens the full history. Conversations are private to the signed-in user and scoped to the selected app.

**Health** charts error rate and p95 latency for the selected time range (the last hour by default), compares them with the previous period, and shows deployment pins. Click a pin to open the deployment; use **More home actions → Deployment markers** to toggle pins. An app with no telemetry shows setup instructions. An app with no recent traces shows an empty health state.

Home lives at `/home`; existing `/overview` links redirect to it, and `/chat` redirects to Home. Conversation links under `/chat/<id>` continue to work and lead back to Home.

## Shared controls and navigation

- **Find (`F`):** Press `F` anywhere on desktop (outside text inputs and open modals) to open **Find**. It searches navigation pages, dashboards, hosts, alert rules, heartbeat monitors, deployments, incidents, metrics, and your Scout chats, and lets you run natural-language Scout navigation queries such as `"Show the slowest traces from this morning"`. Press `Esc` to close.
- **Toggle sidebar:** Press `Cmd+B` (macOS) or `Ctrl+B` (Linux/Windows) to collapse or expand the sidebar.
- **Time range picker:** [Logs](/docs/product/logs), [Traces](/docs/product/traces), [Metrics](/docs/product/metrics), [Service map](/docs/product/service-map), and [Deployments](/docs/product/deployments) share nine presets (**Last 30 minutes**, **Last hour**, **Last 4 hours**, **Today**, **Last 24 hours**, **Last 3 days**, **Last 7 days**, **Last 2 weeks**, **Last month**) plus a custom date/time calendar range on desktop. [Custom dashboards](/docs/product/dashboards) use fixed header presets (`30m`, `1h`, `4h`, `24h`, `7d`).
- **Live mode:** Polls automatically on [Logs](/docs/product/logs) (every 4 seconds), [Traces](/docs/product/traces) (every 3 seconds), and [Metrics](/docs/product/metrics) (every 2 seconds). On Logs and Traces, **Live mode** is disabled whenever a custom date/time range is active.

## How surfaces connect

A typical investigation moves across Orvo's linked views rather than re-entering filters manually:

1. Open an [Incident](/docs/product/incidents) and follow its **Logs**, **Traces**, **Metrics**, or **Deployments** links, which pre-populate the incident time window.
2. In [Logs](/docs/product/logs), click a record and follow the **Trace** link in **Meta** to open its waterfall in [Traces](/docs/product/traces).
3. From [Service map](/docs/product/service-map), click a service or external dependency and choose **View traces** to open [Traces](/docs/product/traces) filtered to that node and time range.
4. On any [Deployment](/docs/product/deployments) detail page, review the before/after comparison charts and follow **Traces**, **Error traces**, or **Logs** scoped to that service, environment, and rollout window.
5. Select the sparkle icon (**Open Scout**) in the header of any supported detail or selection page to ask [Scout](/docs/product/scout) about what you are looking at.

## Next steps

- [Logs](/docs/product/logs): Search log volume, filter structured attributes, and jump to traces.
- [Traces](/docs/product/traces): Inspect span waterfalls, technology icons, and span attributes.
- [Send your first telemetry](/docs/getting-started/send-your-first-telemetry): Configure OpenTelemetry export for your application.
- [Investigate a production incident](/docs/guides/investigate-a-production-incident): Walk through an end-to-end production debugging workflow.
