---
title: Investigate a production incident
seoTitle: How to investigate a production incident
description: Move from an open Orvo incident through recent deployments, logs, traces, service maps, metrics, and Scout.
updated: 2026-12-31
order: 1
previous: opentelemetry/collector
next: guides/debug-a-slow-request
---

# Investigate a production incident

Use Orvo's incident detail links and cross-surface filters to move from a fired alert or missed heartbeat to the exact failure without rebuilding time ranges by hand.

## 1. Triage from the Incident page

Open **Incidents** (or click **View in Orvo** from a Slack alert message) and select an open incident:

- **Summary & Details:** Check the triggering rule's threshold and **Last observed value** (or the heartbeat's **Expected every**, **Grace period**, and **Last check-in**).
- **Recent deployments:** Inspect up to `5` releases recorded within **2 hours before** the incident opened (`Within 2h before`).
- **Related signals:** Click **Logs**, **Traces**, **Metrics**, or **Deployments** directly from the incident detail page. Telemetry links pre-scope the window to `[openedAt − 10 minutes]` through `[closedAt + 10 minutes]` (or `now` while open); **Deployments** scopes from `[openedAt − 2 hours]`.

## 2. Isolate the failing events in Logs

On the pre-scoped **Logs** view, add filters in **Filter and search logs**:

```text
environment = "production"
service = "checkout-api"
status = "ERROR"
```

If the severity volume histogram shows a burst of red bars, click the tall bar to zoom into that bucket. Click a failing log record and click the **Trace** link under **Meta** to open its distributed trace.

## 3. Trace the failure and dependency blast radius

- **Span waterfall:** In [Traces](/docs/product/traces), follow red error bars down to the first downstream span reporting `Status: Error`. Inspect **Overview**, **Span attributes**, **Resource attributes**, and **Events**. (To jump back to Logs for that request, copy **Trace ID** from **Overview** and filter **Logs** with `trace.id = <TRACE_ID>`.)
- **Service map:** Open **Service map** over the same time window to see whether errors (`≥1%` shown in red) are isolated to one node or propagating from an external database, queue, or API, then click **View traces**.
- **Metrics & Deployments:** Check `$request.error_rate`, `$request.duration` (`95th percentile (p95)`), and `$request.count` in **Metrics** with **Deploys (`N`)** toggled on. If a deploy matches the inflection point, open that release under **Monitoring → Deployments** to inspect the before/after comparison and `service.version` telemetry links.

## 4. Corroborate and resolve with Scout

Click the sparkle icon (**Open Scout**) in the top-right header on the incident, log, trace, or deployment detail page—or click **Ask Scout** on the Slack notification—to have [Scout](/docs/product/scout) cross-check logs, traces, metrics, and deployments with the active record context.

Once mitigated:

- Click **Resolve** when the incident clears (or let the next alert evaluation / heartbeat check-in auto-resolve it).
- Click **Dismiss** with a reason (**Expected**, **False positive**, **Not actionable**, or **Other**) for expected maintenance or noise so repeat notifications stay suppressed until recovery.

## Next steps

- [Incidents](/docs/product/incidents): Full reference for incident deduplication, timelines, and outbound windows.
- [Debug a slow request](/docs/guides/debug-a-slow-request): Isolate tail-latency spans and slow dependencies.
- [Find the root cause of an error](/docs/guides/find-the-root-cause-of-an-error): Narrow error spikes by `attribute.*` and release version.
- [Scout](/docs/product/scout): Learn how page context and approval-gated incident actions work.
