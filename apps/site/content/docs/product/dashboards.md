---
title: Custom dashboards
description: Build dashboards around the logs, traces, metrics, and health signals that matter to you.
order: 4.5
previous: product/metrics
next: product/alerts
---

# Custom dashboards

Bring the signals you check together into one view. Start with a template, build a dashboard yourself, or ask [Scout](/docs/product/scout) to help.

![Cartlane API monitoring dashboard showing request volume, error rate, p95 latency, and the slowest endpoints](/docs/screenshots/product/dashboards-api-monitoring.png)

## Create a dashboard

Open **Dashboards** in your app. Choose **New dashboard** to start with an empty dashboard, or open the adjacent menu for **Create from template** and **Create with Scout**.

Templates include:

- Application overview
- Service health
- Latency and performance
- Log monitoring
- Infrastructure monitoring
- API monitoring
- AI & LLM monitoring
- Reliability & uptime

A template gives you an editable set of panels. It needs the corresponding telemetry to display data: for example, infrastructure panels need host metrics, and AI panels need instrumented AI requests.

## Add and configure panels

In the dashboard editor, use **Add panel** to choose a visualisation and configure its data. Orvo supports eight panel types:

| Panel type  | Use it for                                                      |
| ----------- | --------------------------------------------------------------- |
| Time series | Compare signals over time.                                      |
| Stat        | Highlight a single value, such as request count or p95 latency. |
| Table       | Inspect grouped results and compare values.                     |
| Bar         | Compare categories such as services, endpoints, or models.      |
| Donut       | Show how an additive total is distributed across categories.    |
| Gauge       | Show a value against a configured range.                        |
| Logs        | Keep recent events alongside summary signals.                   |
| Text        | Add notes and context for people reading the dashboard.         |

Data panels can use logs, traces, metrics, incidents, or heartbeats, depending on the panel type and measure. The editor offers the compatible options for each panel. Set filters, grouping, and units to make the result useful for your workload.

## Build with Scout

Choose **Create with Scout** when you want help turning a question into a dashboard. Describe the services, signals, and comparisons you want to see. For example:

> Build an API health dashboard with request volume, error rate, p95 latency, and the slowest endpoints.

Review the panels and their configuration before saving. Scout can help with the dashboard definition; the underlying telemetry still needs to be available in your app.

## Read and organise dashboards

Compare panels over the same time window. Pin dashboards you revisit or duplicate one as a starting point.

## Best practices

- Give each dashboard a clear purpose, such as API health or infrastructure capacity.
- Start with a few useful panels and add more when they answer a specific question.
- Keep service and environment filters consistent when comparing panels.
- Follow unexpected trends into logs or traces for the underlying events.

## Related pages

- [Metrics](/docs/product/metrics)
- [Logs](/docs/product/logs)
- [Traces](/docs/product/traces)
- [Hosts](/docs/product/hosts)
- [Scout](/docs/product/scout)
