---
title: Find the root cause of an error
seoTitle: How to find the root cause of an error
description: Filter error logs and failed traces, follow Meta Trace links, and isolate the failing service or release.
updated: 2026-12-31
order: 3
previous: guides/debug-a-slow-request
next: guides/monitor-a-cron-job
---

# Find the root cause of an error

When an error spike hits, avoid reading individual exceptions in isolation—isolate the failing slice in **Logs**, jump into its **Trace** waterfall to find the first failing downstream span, and verify blast radius in **Metrics**, **Service map**, and **Deployments**.

## 1. Isolate the failing slice in Logs

Open **Telemetry → Logs**. If a red bar appears in the severity volume histogram, click that bar to zoom into the spike, then filter in **Filter and search logs**:

```text
environment = "production"
service = "checkout-api"
status = "ERROR"
```

Add structured attributes using `attribute.<key>` (or flattened JSON paths like `attribute.error.code` or `resource.service.version`) to check whether errors cluster around one endpoint, payment provider, or build SHA.

## 2. Follow the log's Trace link to the origin span

Click a failing log row to open its detail drawer, copy or read the message, and click **Trace** under **Meta** (shown whenever the log carried an OTLP `TraceId` with matching spans in Orvo).

In the **Traces** waterfall:

1. Scan red error bars from top to bottom to see where `Status: Error` first appeared—downstream database, queue, or external HTTP failures often explain why the upstream API returned 500.
2. Select the earliest failing span and check **Overview** (`Status`, `status_message`), **Span attributes**, and **Events** (exception messages and stack traces).
3. If you started directly in **Traces** (`trace.status = error`), copy **Trace ID** from **Overview** and filter **Logs** with `trace.id = <TRACE_ID>` for surrounding log context.

## 3. Confirm blast radius and recent changes

- **Metrics:** Inspect `$request.error_rate` (`Average`) and `$request.error_count` (`Events per minute`) grouped by service, with **Deploys (`N`)** toggled on.
- **Service map:** Check which nodes crossed `1%` error rate (highlighted in red) and click **View traces** on the offending downstream dependency.
- **Deployments:** Open the latest release under **Monitoring → Deployments** and click **Error traces** under **Explore after deployment**, or click the header sparkle icon (**Open Scout**) on the log or trace detail page to let [Scout](/docs/product/scout) correlate `service.version` and recent deployments.

## Next steps

- [Logs](/docs/product/logs): Reference for `status`, `attribute.*`, `resource.*`, and JSON chip flattening.
- [Traces](/docs/product/traces): Filter by `trace.status`, `status.message`, and `dependency.name`.
- [Track a deployment](/docs/guides/track-a-deployment): Tie errors to exact commits and rollouts.
