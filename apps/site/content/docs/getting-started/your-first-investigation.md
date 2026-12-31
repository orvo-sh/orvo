---
title: Your first investigation
seoTitle: Investigate your first error spike
description: Trace an error spike from an incident or log record through waterfalls, metrics, deployments, and Scout.
updated: 2026-12-31
order: 4
previous: getting-started/verify-your-setup
next: getting-started/self-hosting
---

# Your first investigation

When something breaks in production, follow this sequence across Orvo's connected surfaces rather than hunting through disconnected screens.

## 1. Start from an incident, service map, or Find (`F`)

- **From an incident:** Open **Incidents**, click an open incident, and check **Recent deployments** (`Within 2h before`) alongside **Related signals** (**Logs**, **Traces**, **Metrics**, and **Deployments** buttons pre-scoped to the incident time window).
- **From Service map:** Open **Service map**, look for red nodes (`≥1%` error rate) or high p95 latency, click the node, and choose **View traces**.
- **From anywhere with `F`:** Press `F` on desktop to open **Find** and run a natural-language query such as `"Show the slowest traces from this morning"`.

## 2. Isolate the failing events in Logs

Open **Telemetry → Logs** and click **Filter and search logs** to narrow down the spike:

```text
service = "checkout-api"
environment = "production"
status = "ERROR"
message contains "timeout"
```

If the severity volume histogram shows a spike, click the tall red bar to zoom the time range directly to that bucket. Click a failing log row to inspect its attributes, then click the **Trace** link under **Meta** to open its distributed trace.

## 3. Locate the bottleneck or failure in Traces

In **Telemetry → Traces**, the waterfall orders spans across services with technology icons for databases, queues, and external HTTP APIs:

- Follow red error bars down to the first downstream span reporting an error (`Status: Error`).
- Click that span to inspect **Overview** (status message, duration, service, environment), **Span attributes**, **Resource attributes**, and **Events**.
- **Pivot back to Logs if needed:** Copy **Trace ID** from the span **Overview** card, open **Telemetry → Logs**, and filter with `trace.id = <TRACE_ID>`.

## 4. Check blast radius in Metrics and Deployments

Open **Telemetry → Metrics** and compare across services using Orvo's built-in trace-derived signals:

- `$request.error_rate` (`Average`) — see whether errors affect one service or every service.
- `$request.duration` (`95th percentile (p95)`) — check whether tail latency climbed across the fleet.
- `$request.count` (`Events per minute`) — verify whether a traffic surge or drop coincided with the spike.

Toggle **Deploys (`N`)** above the chart to check whether a release pin lines up with the inflection point. Click a pin—or open **Monitoring → Deployments**—to review the before/after **Error rate**, **p95 latency**, and **Throughput** comparison and follow **Error traces** or **Logs** for that release.

## 5. Verify with Scout

On any trace detail page, selected log record, selected metric, incident detail page, or deployment detail page, click the sparkle icon (**Open Scout**) in the top-right header. [Scout](/docs/product/scout) starts with the context of the record you are viewing and can search corroborating logs, traces, metrics, and deployments—or help you resolve the incident and tune the alert rule once the fix ships.

## Next steps

- [Telemetry](/docs/concepts/telemetry): Learn how Orvo classifies logs, spans, metrics, hosts, deployments, and heartbeats.
- [Investigate a production incident](/docs/guides/investigate-a-production-incident): Detailed runbook for live outages.
- [Debug a slow request](/docs/guides/debug-a-slow-request): Isolate tail-latency spans and slow dependencies.
- [Find the root cause of an error](/docs/guides/find-the-root-cause-of-an-error): Correlate error spikes with attributes and releases.
