---
title: Create useful alerts
seoTitle: How to create useful monitoring alerts
description: Configure Orvo threshold alerts on $request.* and OTLP metrics that catch real regressions without paging on noise.
updated: 2027-01-02
order: 6
previous: guides/track-a-deployment
next: guides/reduce-noisy-alerts
---

# Create useful alerts

Every alert rule in **Monitoring → Alerts** evaluates a single numeric metric over a rolling window and opens a `critical` [Incident](/docs/product/incidents) when breached. Start with your app's two seeded rules and expand carefully around customer-facing symptoms.

## 1. Wire up your default rules first

Every new Orvo app starts with two enabled rules:

- **High error rate:** `$request.error_rate` (`Average`) `> 5%` over `5` minutes (repeat every `15` minutes).
- **Slow requests:** `$request.duration` (`95th percentile (p95)`) `> 1000 ms` over `15` minutes (repeat every `30` minutes).

Create an email, Slack, or webhook destination under **Settings → Notification destinations** and attach it to both rules so breaches actually reach your team.

## 2. Recommended starter rules by symptom

| Symptom to catch | Metric & measure | Condition & filters |
| --- | --- | --- |
| **Endpoint or service failures** | `$request.error_rate` · `Average` | `> 2%` (or `> 5%`) over `5–10` min, scoped in **Filters** to `service.name` and `deployment.environment = production`. |
| **Tail latency degradation** | `$request.duration` · `95th percentile (p95)` | Threshold above baseline (e.g., `> 1000 ms`) over `10–15` min, optionally filtered by `operation.name` for critical endpoints. |
| **Traffic collapse or surge** | `$request.count` · `Events per minute` | `< minimum` or `> spike` over `5–15` min for critical APIs. |
| **Container CPU saturation** | `container.cpu.utilization` · `Average` | `> 85%` over `10` min (Orvo automatically groups this metric per container and opens separate container incidents). |
| **Host CPU pressure** | `system.cpu.utilization` · `Average` | `< 10%` over `10` min, with **Filters** set to `state = idle` and your `host.name`. CPU is reported per state, so low `idle` means a busy host. |
| **Host memory pressure** | `system.memory.utilization` · `Average` | `> 90%` over `10` min, with **Filters** set to `state = used` and your `host.name`. |

## 3. Know what threshold alerts do not detect

- **Missing telemetry (`No data`):** Threshold alerts skip evaluation when no matching points arrive in the window—they never open incidents on missing data. Use [Heartbeats](/docs/product/heartbeats) to alert when a scheduled job stops checking in, and monitor [Hosts](/docs/product/hosts) for **Not reporting** servers.
- **Severity & incidents:** Every firing alert rule opens a `critical` incident; use destination routing (for example, dedicated Slack channels vs. paging webhooks) to separate customer-impacting rules from secondary infrastructure rules.
- **Draft with Scout:** Click **Create with Scout** on **Monitoring → Alerts** (or click **Open Scout** inside any rule editor) to configure conditions, filters, and destinations in plain language.

## Next steps

- [Reduce noisy alerts](/docs/guides/reduce-noisy-alerts): Tune windows, scope filters, and re-notifications.
- [Alerts](/docs/product/alerts): Complete reference for comparators, limits, and webhook delivery retries.
- [Heartbeats](/docs/product/heartbeats): Catch silent cron and worker failures.
