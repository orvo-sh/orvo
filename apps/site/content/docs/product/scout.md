---
title: Scout
seoTitle: Use Scout in Orvo
description: How to use Scout in Orvo: what to ask, where to open it, which actions need your approval, and how credits are counted.
updated: 2027-01-02
order: 12
previous: product/deployments
next: opentelemetry/overview
---

# Scout

**Scout** is Orvo's built-in investigation and operations assistant, scoped to the current app. Ask questions in plain language, inspect evidence with clickable deep links into traces and deployments, edit dashboards and alert rules live in your browser, and approve operational changes inline.

## What to ask

Scout does best when you name a service, a time, or a record. Opening it from an incident, trace, or deployment gives it that context for you.

| To | Ask |
| --- | --- |
| Start on an incident | "What changed in the 30 minutes before this started?" |
| Check a release | "Did v2.14.3 make payments slower or cause more errors?" |
| Explain a slow request | "Which span in this trace took the longest, and is that normal?" |
| Group a pile of errors | "Group the checkout-api errors from the last hour by message." |
| Look after scheduled jobs | "Which heartbeat monitors missed a check-in this week?" |
| Set up monitoring | "Create an alert for when checkout p95 goes over a second." |

If an answer is too broad, narrow it to one service, environment, or hour. Scout links to the logs, traces, and deployments it used, so open them to check an answer before you act on it.

## Where to open Scout

| Entry point                            | How it opens & what it does                                                                                                                                                                                                         |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Home** sidebar link                  | Opens Home (`/home`) with the Scout composer, suggested investigation, recent conversations, and the **Conversations** history button. Sending a message opens the full-page conversation; existing `/chat` links redirect to Home. |
| Header sparkle button (**Open Scout**) | Opens the collapsible right rail (`420px` on desktop) and resumes an existing thread for that record or starts a new one with page context.                                                                                         |
| **Create with Scout**                  | Available on [Dashboards](/docs/product/dashboards) and [Alerts](/docs/product/alerts); creates a draft and opens the rail connected to the live editor.                                                                            |
| **Find (`F`)**                         | Bottom Scout row runs natural-language navigation across pages, records, and filtered Logs, Traces, or Deployments views.                                                                                                           |
| **Ask Scout** in Slack                 | Interactive button on Slack alert notifications to investigate an open incident directly from Slack.                                                                                                                                |

### Supported page contexts

The header sparkle button (**Open Scout**) appears on routes that pass record or selection context:

| Page                                                           | Context passed automatically                                                                               |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [Logs](/docs/product/logs) _(when a row is selected)_          | Selected log ID, message preview, `serviceName`, and `severity`.                                           |
| [Traces](/docs/product/traces) _(detail page)_                 | `traceId` and root span name.                                                                              |
| [Metrics](/docs/product/metrics) _(when a metric is selected)_ | Selected `metricName`.                                                                                     |
| [Incidents](/docs/product/incidents) _(detail page)_           | Incident ID, title, `severity`, and `status`.                                                              |
| [Heartbeats](/docs/product/heartbeats) _(detail page)_         | Monitor ID, name, current status, expected interval, grace period, last check-in, and open incident count. |
| [Deployments](/docs/product/deployments) _(detail page)_       | Deployment ID, `service`, `environment`, `version`, `status`, `commitSha`, and `deployedAt`.               |
| [Dashboards](/docs/product/dashboards) _(detail page)_         | Dashboard ID, name, panel count, time range, editing state, and live dashboard editor tools.               |
| [Alerts](/docs/product/alerts) _(rule editor)_                 | Rule ID, condition fields, draft state, and live rule editor tools.                                        |

List pages (without a selected record), **Home**, **Service map**, and **Hosts** do not render the header sparkle button—use the Scout composer on **Home** or press `F` instead.

<figure>
  <img src="/docs/screenshots/product/scout-checkout.webp" alt="Scout right rail investigating a failed Cartlane checkout alongside the trace waterfall" loading="lazy" />
  <figcaption>The Scout rail open beside a checkout trace waterfall, surfacing connection pool wait evidence and links.</figcaption>
</figure>

## What Scout can do

- **Read-only investigation (no approval required):** Summarize app health (`get_app_overview`), search logs (`search_logs`, `get_log`), search traces and service dependencies (`search_traces`, `get_trace`, `get_service_graph`), query metrics and alert options (`query_metrics`, `get_alert_metric_options`), inspect dashboards and run panel queries (`list_dashboards`, `get_dashboard`, `query_dashboard_panel`), inspect incidents (`list_incidents`, `get_incident`), check deployments (`list_deployments`, `get_deployment_impact`), and inspect alert rules, notification destinations, heartbeat monitors, and check-in history (`list_alert_rules`, `get_alert_rule`, `list_notification_destinations`, `list_heartbeat_monitors`, `get_heartbeat_monitor`, `get_heartbeat_check_in_history`).
- **Live browser editors:** On [Dashboards](/docs/product/dashboards) and [Alerts](/docs/product/alerts) detail pages, Scout can directly update panels, layouts, conditions, filters, notifications, create email/webhook destinations, and save your draft in the open browser tab.
- **Operational changes (explicit approval required):** When Scout proposes renaming the app (`update_app`), creating/updating/enabling/disabling/deleting alert rules, creating/updating/pausing/resuming/deleting heartbeat monitors, regenerating a heartbeat secret, sending a heartbeat test alert, or resolving/dismissing an incident, it pauses with an **Approve this action?** card showing the intent and **Approve** / **Deny** buttons.

## Navigate with Find (`F`)

Press `F` on desktop to open **Find** and type a natural-language navigation prompt (such as `"Logs from last week"` or `"Show the slowest traces from this morning"`). Scout navigation can jump to any dashboard page, resolve named or latest records, or apply up to 8 filters, time ranges, and sorting on [Logs](/docs/product/logs), [Traces](/docs/product/traces), and [Deployments](/docs/product/deployments). Natural-language navigation is rate-limited to **10 requests per 60 seconds** per user.

## Attachments, credits, and limits

- **Attachments:** Up to **5** files per message, maximum **10 MB** each (`JPEG`, `PNG`, `GIF`, `WebP`, `PDF`, `JSON`, `text/plain`, `Markdown`, and `CSV`).
- **Credits:** The Pro plan includes **1,200 Scout credits** per billing period, with optional overage at **$1 per 1,000 credits** (and an optional monthly overage cap). For a metered Scout turn, Orvo adds up the reported usage from its model calls. It multiplies `input tokens + 6 × output tokens` by `0.00024`, then rounds up once to a whole credit (minimum one). Output tokens include billed reasoning. A turn with 10,000 input tokens and 1,000 output tokens uses 4 credits.
- **Run limits:** Up to **12** tool steps per response, a **120,000-character** tool output budget per run, and up to **40** recent messages (`100,000` characters) retained in model context.

## Scout vs MCP

Scout runs inside Orvo and Slack with live browser editors and approval-gated write actions. The [MCP integration](/docs/integrations/mcp) gives external AI assistants read-only OAuth (`mcp:read`) access to **14** organization tools at `https://app.orvo.sh/api/mcp`.

## Troubleshooting

- **No sparkle button in the page header.** Select a log row or metric, open a detail page, or ask Scout from **Home**.
- **"This organization has used its Scout credits for the current billing period."** Enable Scout overage billing in organization settings or wait for the next billing cycle.
- **"Tool output budget reached. Use narrower filters or answer from the evidence already collected."** Narrow your prompt to a specific service, environment, or shorter time window.
- **"Too many Scout requests. Try again in a minute."** **Find** natural-language navigation allows up to 10 requests every 60 seconds.
- **"The target editor is no longer active. Stop editing this page."** You navigated away from the dashboard or alert rule editor while Scout was connected to that tab; re-open Scout on the new page.

## Next steps

- [MCP integration](/docs/integrations/mcp): Connect external assistants to Orvo's read-only MCP endpoint.
- [Investigate a production incident](/docs/guides/investigate-a-production-incident): Pair Scout with logs, traces, and deployments.
- [Custom dashboards](/docs/product/dashboards): Build and rearrange panels with **Create with Scout**.
- [Alerts](/docs/product/alerts): Draft metric threshold rules with Scout's live rule editor.
