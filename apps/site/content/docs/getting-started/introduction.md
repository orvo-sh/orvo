---
title: Introduction
seoTitle: Introduction to Orvo observability
description: Understand Orvo's workspace model, telemetry surfaces, and how the documentation is organized.
updated: 2027-01-02
order: 1
previous: undefined
next: getting-started/send-your-first-telemetry
---

# Introduction

Orvo is an OpenTelemetry-native observability platform built around how engineers investigate production issues—connecting logs, traces, service maps, metrics, custom dashboards, host health, deployments, heartbeats, alerts, incidents, and AI-assisted debugging in one app.

Want to look around first? [Explore the demo](https://demo.orvo.sh): the real interface on sample data, with no account needed.

## Workspace hierarchy

- **Organization:** Holds billing, members, Slack/GitHub/MCP integrations, and notification permissions. Creating an organization starts a **14-day Pro trial** (`30`-day telemetry retention, `150 GiB` included monthly ingestion, and `1,200` Scout credits).
- **App:** Isolates telemetry, ingestion keys, alert rules, heartbeat monitors, host enrollments, deployments, dashboards, incidents, and Scout threads. Creating a new app automatically provisions a **Default key** and two enabled alert rules (**High error rate** and **Slow requests**).
- **Services and environments:** Populated from your OpenTelemetry resource attributes (`service.name`, `deployment.environment.name`, and `service.version`).

## What Orvo covers

| Area | What it handles |
| --- | --- |
| [Logs](/docs/product/logs) | Severity volume histogram, structured filtering, JSON flattening, live polling, and `Trace` links. |
| [Traces](/docs/product/traces) | Grouped request/job list, duration and attribute filters, and span waterfalls with technology icons. |
| [Service map](/docs/product/service-map) | Live dependency graph across instrumented services, databases, queues, and external APIs. |
| [Metrics](/docs/product/metrics) | OTLP `Sum`/`Gauge`/`Histogram` series plus built-in `$request.*` metrics from `Server` spans. |
| [Custom dashboards](/docs/product/dashboards) | 24-column grid with 8 visualizations, 8 built-in templates, 5 data sources, and **Create with Scout**. |
| [Hosts](/docs/product/hosts) | Linux server CPU, memory, disk, load, and filesystems via Orvo Agent. |
| [Alerts](/docs/product/alerts) & [Incidents](/docs/product/incidents) | 1-minute metric threshold rules that open incidents and deliver to email, Slack, or webhooks. |
| [Heartbeats](/docs/product/heartbeats) | Dead-man's switch `GET`/`POST` check-ins for cron jobs and scheduled workers. |
| [Deployments](/docs/product/deployments) | Release tracking via GitHub Actions or HTTP API with before/after performance comparisons and chart pins. |
| [Scout](/docs/product/scout) & **Find (`F`)** | Built-in investigation assistant, live dashboard/alert rule editors, keyboard search, and natural-language navigation. |
| [MCP](/docs/integrations/mcp) | Read-only OAuth (`mcp:read`) endpoint at `https://app.orvo.sh/api/mcp` for external coding assistants. |

## How these docs are organized

1. **Getting started:** Send your first OpenTelemetry signals, verify ingestion, and run an investigation.
2. **Concepts:** How Orvo models signals, services, environments, attributes, retention, and incidents.
3. **Product:** Screen-by-screen manuals for every Orvo view, filter, control, and troubleshooting state.
4. **OpenTelemetry:** OTLP HTTP configuration, language guides (Node.js, Go, Python, Java, .NET, Rust), and the Collector.
5. **Guides:** Task-based workflows for incidents, slow requests, errors, cron jobs, deployments, and alerting.
6. **Integrations:** Slack, email, webhooks, GitHub Actions, and the MCP server.
7. **Reference:** Ingest HTTP API, environment variables, limits, and error codes.

## Quick start path

1. Create an app and copy your **Default key** from **Home → Start sending telemetry** or **Settings → Ingestion keys** (or copy the **Set up with agent** prompt backed by `https://orvo.sh/SKILL.md`).
2. Export traces, logs, and metrics over OTLP HTTP (`https://ingest.orvo.sh`).
3. Verify your signals in **Home**, **Traces**, **Logs**, **Metrics**, and **Service map**.
4. Add an email, Slack, or webhook destination under **Settings → Notification destinations** and attach it to the two default alert rules.

## Next steps

- [Send your first telemetry](/docs/getting-started/send-your-first-telemetry): Configure OTLP HTTP export and send your first events.
- [Verify your setup](/docs/getting-started/verify-your-setup): Confirm resource attributes, trace correlation, and ingest status codes.
- [Product overview](/docs/product/overview): Explore the sidebar layout and shared controls across Orvo.
- [OpenTelemetry overview](/docs/opentelemetry/overview): Review OTLP endpoints, headers, and semantic conventions.
