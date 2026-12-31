---
title: Incidents
seoTitle: How incidents open, group, and resolve
description: Understand how Orvo opens, deduplicates, suppresses, resolves, and correlates production incidents.
updated: 2026-12-31
order: 6
previous: concepts/retention
next: product/overview
---

# Incidents

An **Incident** is Orvo's stateful record of an active or historical production failure opened by a threshold [Alert](/docs/product/alerts) or a missed [Heartbeat](/docs/product/heartbeats).

## How incidents are opened and deduplicated

- **Sources:** Threshold alert breaches (`alert_threshold`) and missed heartbeat monitors (`heartbeat_missed`). Both open at `critical` severity.
- **One open incident per source:** Orvo enforces a partial unique index so there is at most **one `open` incident per source key** (`alert:{ruleId}:{entityType}:{entityId}` or `heartbeat:{monitorId}:missed`). Subsequent breaches while the incident remains open append `Alert triggered` events and respect the alert's **Repeat notification every** setting rather than paging with duplicate incidents.
- **Entity scope:** Rules evaluate at `app` scope by default. Alerting on `container.cpu.utilization` groups by container and opens separate per-container incidents.

## Lifecycle and state transitions

```text
open ──(recovery / check-in / rule disabled or deleted / monitor paused or deleted / manual Resolve)──▶ resolved
 │
 └──(manual Dismiss with reason)──▶ dismissed (suppresses repeat openings until condition recovers)
```

- **Auto-resolution:** Orvo automatically marks an open incident `resolved` and sends recovery notifications when an alert returns within threshold or a heartbeat receives a check-in. Disabling/deleting an alert rule or pausing/deleting a heartbeat monitor also resolves open incidents immediately (without queuing a recovery alert).
- **Missing data (`No data`):** Threshold alerts never open or resolve incidents when telemetry is missing—existing open incidents stay open until matching telemetry confirms recovery.
- **Dismissal and suppression:** Dismissing an open incident requires a reason (**Expected**, **False positive**, **Not actionable**, or **Other** up to `500` characters) and suppresses repeat incident creation for that source key until the condition recovers.
- **Immutability:** Closed (`resolved` or `dismissed`) incidents cannot be reopened. A fresh failure after resolution creates a new incident.

## Built-in investigation context

Every incident detail view connects operational history to your telemetry automatically:

- **Timeline & notification history:** Merges lifecycle events (`Incident opened`, `Alert triggered`, `Heartbeat missed`, `Heartbeat recovered`, `Incident resolved`, `Incident dismissed`) with delivery status (`Sent`, `Failed`, `Queued`).
- **Recent deployments:** Surfaces up to `5` [Deployments](/docs/product/deployments) recorded within **2 hours before** the incident opened (prioritizing matching service names).
- **Related signals:** Direct links to **Logs**, **Traces**, and **Metrics** pre-scoped to `[openedAt − 10m]` through `[closedAt + 10m]` (or `now`), plus **Deployments** from `[openedAt − 2h]`.

## Next steps

- [Incidents](/docs/product/incidents): Navigate the Incidents UI, list tabs, and outbound telemetry links.
- [Alerts](/docs/product/alerts): Configure metric threshold rules and notification destinations.
- [Heartbeats](/docs/product/heartbeats): Monitor scheduled jobs with `GET`/`POST` check-ins.
- [Investigate a production incident](/docs/guides/investigate-a-production-incident): Follow an incident to root cause.
