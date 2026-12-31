---
title: Incidents
seoTitle: Incident triage and investigation
description: Triage alert and missed-heartbeat incidents, inspect timelines and nearby deployments, and jump to telemetry.
updated: 2026-12-31
order: 10
previous: product/hosts
next: product/deployments
---

# Incidents

**Incidents** in the top-level sidebar tracks active and past production problems opened by threshold alerts or missed heartbeats, connecting notifications, event history, nearby deployments, and time-scoped telemetry links in one place.

<figure>
  <img src="/docs/screenshots/product/incidents.webp" alt="Incident detail page for High checkout error rate showing the summary strip, telemetry deep links, timeline, recent deployments, and notifications" loading="lazy" />
  <figcaption>An open incident detail view connecting alert timeline events, nearby deployments, notification deliveries, and scoped telemetry links.</figcaption>
</figure>

## How incidents are opened

An incident is created automatically whenever:

- An enabled [Alert](/docs/product/alerts) rule breaches its threshold (`alert_threshold`), or
- An active [Heartbeat](/docs/product/heartbeats) monitor passes its expected interval plus grace period (`heartbeat_missed`).

Both open at `critical` severity. Orvo enforces at most **one open incident per source** (alert rule + entity, or heartbeat monitor). Repeated breaches while an incident is open append `Alert triggered` events and honor the rule's re-notification interval instead of opening duplicate incidents.

## The incidents list

The list loads up to the **500** most recent incidents (`15` per page, newest first), while **Overview** displays up to **3** open incidents. Filter by status using the **All**, **Open**, **Resolved**, and **Dismissed** tabs.

Each row displays the incident title, severity and status badges, originating Alert or Heartbeat name, affected entity or service, opened/closed timestamps, an outbound link to the source rule or monitor, and inline **Resolve** and **Dismiss** actions for open incidents.

## Inspect an incident

Open an incident to view five sections:

- **Summary strip:** Live-updating **Duration**, **Started**, **Resolved** or **Dismissed** timestamp, and **Affected** entity.
- **Timeline:** Chronological merge of incident lifecycle events (**Incident opened**, **Alert triggered**, **Heartbeat missed**, **Heartbeat recovered**, **Incident resolved**, **Incident dismissed**) and notification deliveries (**Notification sent**, **Notification failed**, **Notification queued**).
- **Details:** Source link to the originating alert or heartbeat, threshold and last observed value (for alerts) or expected interval, grace period, and last check-in (for heartbeats), plus the dismissal reason if dismissed.
- **Recent deployments:** Up to **5** [Deployments](/docs/product/deployments) recorded within **2 hours before** `openedAt` (prioritizing deployments matching the incident's service, falling back to any deployment in the app).
- **Notification history:** Table of **Destination**, **Event**, **Status** (`Sent`, `Failed`, or `Queued`), and **Time**.

## Jump to related telemetry

Every incident detail page provides direct links into Orvo's telemetry views scoped to the incident window:

| Link | Time window passed |
| --- | --- |
| **Logs**, **Traces**, **Metrics** | `[openedAt − 10 minutes]` to `[closedAt + 10 minutes]` (or `now` while open). |
| **Deployments** | `[openedAt − 2 hours]` to the end of the incident window. |

Outbound links pass `start` and `end` timestamps only—add service or environment filters on the destination page when narrowing multi-service apps.

## Resolve or dismiss an incident

| Action | When to use & behavior |
| --- | --- |
| **Resolve** | Marks the incident `resolved` (`Incident resolved` event). Happens automatically when an alert recovers or a heartbeat checks in, or manually from the list, detail page, Slack, or Scout. |
| **Dismiss** | Opens a confirmation dialog requiring a reason (**Expected**, **False positive**, **Not actionable**, or **Other** with up to `500` characters) and suppresses repeat incidents for the same condition. |

Closed (`resolved` or `dismissed`) incidents cannot be reopened. If the underlying condition triggers again after resolution, Orvo opens a new incident record.

## Manage incidents from an assistant

- **Scout:** Every incident detail page includes the header sparkle button (**Open Scout**), passing the incident ID, title, severity, and status to [Scout](/docs/product/scout). Slack alert notifications also include **Ask Scout** and **Resolve** buttons. Scout exposes `list_incidents`, `get_incident`, and approval-gated `resolve_incident` and `dismiss_incident`.
- **MCP:** The external [MCP server](/docs/integrations/mcp) exposes read-only `list_incidents` (`status`, `sourceType`, `sourceId`, `entityId`, `limit` 1–25) and `get_incident` (up to 50 events and 20 deliveries).

## Troubleshooting

- **"No incidents found."** No alert rules or heartbeat monitors have triggered yet, or the active status tab has no matching records.
- **"No notifications recorded."** No notification destinations were attached to the alert rule or heartbeat monitor when the incident opened.
- **"Provide a dismissal reason."** Selecting **Other** in the dismiss dialog requires a non-empty explanation.
- **A dismissed condition does not open a new incident.** Dismissing sets suppression for that source key to avoid re-alerting on expected noise.
- **Need to reopen a resolved incident.** Closed incidents are immutable; if the alert condition still breaches, the next 1-minute evaluation cycle opens a new incident.

## Next steps

- [Alerts](/docs/product/alerts): Adjust thresholds, windows, and notification destinations.
- [Heartbeats](/docs/product/heartbeats): Configure scheduled job monitoring and grace periods.
- [Deployments](/docs/product/deployments): Send CI/CD release metadata so deployments correlate with incidents.
- [Investigate a production incident](/docs/guides/investigate-a-production-incident): Follow an incident from page to root cause.
