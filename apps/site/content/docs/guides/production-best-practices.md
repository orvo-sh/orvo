---
title: Production best practices
seoTitle: OpenTelemetry production best practices
description: OpenTelemetry, deployment, alerting, and dashboard conventions for running Orvo reliably in production.
updated: 2026-12-31
order: 8
previous: guides/reduce-noisy-alerts
next: integrations/slack
---

# Production best practices

A few OpenTelemetry and operational conventions keep Orvo fast, low-noise, and easy to query across every surface.

## 1. Lock down resource identity

- Always set `service.name`, `deployment.environment.name` (`production`, `staging`), and `service.version` (preferably the deployed Git commit SHA) on a shared OpenTelemetry `Resource` across traces, logs, and metrics.
- Keep `service.name` stable across restarts—never embed pod IDs, container IDs, or environments inside `service.name`.

## 2. Emit clean HTTP `Server` spans and context propagation

- Ensure each handled HTTP request produces one `Kind: Server` span carrying `http.request.method`, a low-cardinality templated `http.route` (such as `/orders/{id}`), and numeric `http.response.status_code`. This powers `$request.*` metrics, [API monitoring dashboards](/docs/product/dashboards), and normalized trace names.
- Propagate W3C `traceparent` headers across every HTTP, RPC, and queue boundary so [Traces](/docs/product/traces) and [Service map](/docs/product/service-map) connect upstream and downstream dependencies.

## 3. Structure logs and strip secrets

- Route application logs through an OpenTelemetry logger bridge (Pino, Winston, `slog`, Python `logging`, Logback, `ILogger`, `tracing`) inside active spans so `TraceId`/`SpanId` attach automatically for **Meta → Trace** links.
- Emit structured attributes (`attribute.*`) instead of stuffing key-value pairs into message prose, and scrub tokens, passwords, and raw PII before exporting.

## 4. Keep OTLP metrics consistent and within ingest limits

- Use `Sum`, `Gauge`, and explicit-bucket `Histogram` instruments—Orvo silently drops `ExponentialHistogram` and `Summary` metrics.
- Keep metric types, units, and explicit histogram bucket boundaries consistent per metric name across services so queries and [Alerts](/docs/product/alerts) never fail with unit or bucket mismatches.
- Use the [OpenTelemetry Collector](/docs/opentelemetry/collector) with `memory_limiter` and `batch` processors to stay under the `10 MiB` OTLP HTTP payload limit and bridge any gRPC-only SDKs.

## 5. Connect operational context

- Send release events via [orvo-sh/deploy-action@v1](/docs/integrations/github) or `POST /v1/deployments` with `service` and `environment` matching your OTel resource attributes.
- Monitor cron jobs and queue workers with [Heartbeats](/docs/product/heartbeats) and Linux servers with [Orvo Agent](/docs/product/hosts).
- Pin curated [Custom dashboards](/docs/product/dashboards) per service or incident response team, and use **Find (`F`)**, [Scout](/docs/product/scout), and [MCP](/docs/integrations/mcp) during triage.

## Next steps

- [Slack integration](/docs/integrations/slack): Receive interactive alerts and run Scout in Slack.
- [OpenTelemetry overview](/docs/opentelemetry/overview): Review OTLP HTTP endpoints and semantic conventions.
- [Limits](/docs/reference/limits): Check payload, query, dashboard, alert, and credit caps.
