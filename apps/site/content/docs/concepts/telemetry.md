---
title: Telemetry
seoTitle: 'Telemetry signals: logs, metrics, and traces'
description: How Orvo organizes apps, OpenTelemetry signals, derived metrics, host agents, deployments, and heartbeats.
updated: 2026-12-31
order: 1
previous: getting-started/your-first-investigation
next: concepts/services
---

# Telemetry

Orvo isolates every workspace by **Organization → App → Ingestion key**, then ingests standard OpenTelemetry telemetry alongside first-class deployments, host metrics, and scheduled-job heartbeats.

## Signals and operational inputs

| Signal / input | Ingestion path | Storage & classification | Where it surfaces in Orvo |
| --- | --- | --- | --- |
| **Logs** | `POST /v1/logs` (OTLP HTTP) | ClickHouse `logs_raw` (`30`-day TTL on Pro) | [Logs](/docs/product/logs), [Custom dashboards](/docs/product/dashboards), [Scout](/docs/product/scout), [MCP](/docs/integrations/mcp) |
| **Traces** | `POST /v1/traces` (OTLP HTTP) | ClickHouse `traces_raw` (`30`-day TTL on Pro) | [Traces](/docs/product/traces), [Service map](/docs/product/service-map), [Custom dashboards](/docs/product/dashboards), [Scout](/docs/product/scout), [MCP](/docs/integrations/mcp) |
| **OTLP Metrics** | `POST /v1/metrics` (OTLP HTTP: `Sum`, `Gauge`, explicit `Histogram`) | ClickHouse `metrics_raw`; classifies `system.*` as `host`, `container.*` as `container`, others as `application` | [Metrics](/docs/product/metrics), [Custom dashboards](/docs/product/dashboards), [Alerts](/docs/product/alerts), [Scout](/docs/product/scout), [MCP](/docs/integrations/mcp) |
| **Derived request metrics** | Computed automatically from `Server` (`kind = 2`) spans | `$request.count`, `$request.error_count`, `$request.error_rate`, `$request.duration` | [Metrics](/docs/product/metrics), [Alerts](/docs/product/alerts), [Deployments](/docs/product/deployments) |
| **Host metrics** | Orvo Agent (`host_metrics` receiver every `30s`) | ClickHouse `metrics_raw` (`entity_kind = 'host'`) | [Hosts](/docs/product/hosts), [Metrics](/docs/product/metrics), [Custom dashboards](/docs/product/dashboards) |
| **Deployments** | `POST /v1/deployments` or `orvo-sh/deploy-action@v1` | Postgres deployment records | [Deployments](/docs/product/deployments), [Incidents](/docs/product/incidents), chart pins, [Scout](/docs/product/scout) |
| **Heartbeats** | `GET` or `POST /v1/heartbeats/{token}` | Postgres monitor state + ClickHouse `heartbeat_checkins` | [Heartbeats](/docs/product/heartbeats), [Incidents](/docs/product/incidents), [Scout](/docs/product/scout), [MCP](/docs/integrations/mcp) |

## OTLP HTTP contract

- **HTTP only:** `POST /v1/traces`, `/v1/logs`, and `/v1/metrics` accept `application/x-protobuf` (default) or `application/json` with optional `gzip` compression (up to 4 layers), up to **`10 MiB`** raw and per decompressed layer, returning `202 Accepted` and flushing in ~`5` seconds. Direct gRPC is not supported—use the [OpenTelemetry Collector](/docs/opentelemetry/collector) to bridge gRPC-emitting runtimes.
- **Metric type support:** Orvo stores `Sum`, `Gauge`, and explicit-bucket `Histogram` metrics. `ExponentialHistogram` and `Summary` instruments are currently ignored at ingest (still returning `202 Accepted`).

## Apps vs. services

- **App:** Security and billing boundary. Ingestion keys, alert rules, heartbeat monitors, dashboards, incidents, hosts, and deployments belong to one app.
- **Service (`service.name`):** Logical workload inside an app (such as `api`, `checkout`, or `billing-worker`) that splits telemetry across views and dependency graphs.

## Next steps

- [Services](/docs/concepts/services): How `service.name` and external dependencies work across views.
- [Environments](/docs/concepts/environments): How `deployment.environment.name` separates production, staging, and preview traffic.
- [Attributes](/docs/concepts/attributes): Resource, scope, and signal attribute prefixes and query rules.
- [Retention](/docs/concepts/retention): ClickHouse TTL mechanics, quotas, and non-TTL operational records.
