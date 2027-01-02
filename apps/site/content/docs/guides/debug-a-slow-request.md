---
title: Debug a slow request
seoTitle: How to debug a slow request with traces
description: Diagnose tail latency using $request.duration, Service map, trace duration filters, waterfalls, and logs.
updated: 2026-12-31
order: 2
previous: guides/investigate-a-production-incident
next: guides/find-the-root-cause-of-an-error
---

# Debug a slow request

When latency climbs, work from service-level trends down to the exact slow span and any correlated logs or recent deployments.

## 1. Confirm where latency climbed

- **Metrics (`Telemetry → Metrics`):** Select `$request.duration` and switch aggregations between `Median (p50)`, `95th percentile (p95)`, and `99th percentile (p99)` to see whether the slowdown hits all services or a single `service.name`, and whether a **Deploys (`N`)** marker aligns with the jump.
- **Service map:** Open **Service map**, inspect p95 latency on each service and external dependency node, click the slow node, and click **View traces** to open Traces pre-filtered to that service or dependency.

## 2. Find slow trace examples

Open **Telemetry → Traces** (or press `F` and run `"Show the slowest traces from this morning"`), then sort by **Duration · Desc** and narrow with **Filter and search traces**:

```text
service.name = "checkout-api"
deployment.environment = "production"
trace.duration >= 1s
```

You can also filter by `span.http.route` or `dependency.name` if you already suspect a specific endpoint or external dependency.

## 3. Pinpoint the slow span in the waterfall

Click a slow trace row to open its **Span** waterfall:

- Look for long duration bars, sequential child calls (such as N+1 database queries), or wide gaps between parent and child spans.
- Technology icons show whether time went into PostgreSQL, Redis, Kafka, Stripe, HTTP calls, or framework lifecycle hooks.
- Click the slow span to inspect **Overview** (`Duration`, `Kind`, `Status`), **Span attributes** (such as `db.statement` or `http.route`), and **Events**.

## 4. Check correlated logs and recent releases

- **Pivot to Logs:** There is no one-click Trace → Logs button on the trace page—copy **Trace ID** from the span **Overview** card, open **Telemetry → Logs**, and filter with `trace.id = <TRACE_ID>` to read retries, pool warnings, or slow-query log messages emitted inside that request.
- **Compare releases:** Open **Monitoring → Deployments** (or click a **Deploys** pin in Metrics) to compare **p95 latency** before and after recent rollouts, or click the header sparkle icon (**Open Scout**) on the trace detail page to ask [Scout](/docs/product/scout) to inspect slow spans and related deployments.

## Next steps

- [Traces](/docs/product/traces): Full list of trace filters, duration units, and waterfall technology icons.
- [Service map](/docs/product/service-map): Trace external dependency latency from the caller's perspective.
- [Track a deployment](/docs/guides/track-a-deployment): Compare before/after p95 latency around rollouts.
