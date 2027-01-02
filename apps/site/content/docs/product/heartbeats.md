---
title: Heartbeats
seoTitle: Set up heartbeat monitors
description: How to monitor cron jobs and scheduled tasks in Orvo, with check-in examples for cron, GitHub Actions, and Node.js.
updated: 2027-01-02
order: 8
previous: product/alerts
next: product/hosts
---

# Heartbeats

The **Heartbeats** page under **Monitoring → Heartbeats** tracks scheduled jobs and recurring workers that ping a unique check-in URL on completion. If a check-in misses both its expected interval and grace period, Orvo opens an [Incident](/docs/product/incidents) and notifies your destinations.

<figure>
  <img src="/docs/screenshots/product/heartbeats.webp" alt="Heartbeat monitor detail for Nightly billing sync showing healthy status, next check-in countdown, Check-in history chart, and recent activity" loading="lazy" />
  <figcaption>A heartbeat monitor detail page showing the check-in URL, 30-interval history chart, and recent incident activity.</figcaption>
</figure>

## Check-in endpoint

Send an HTTP `GET` or `POST` request when your job finishes:

```bash
curl -fsS -X POST "https://ingest.orvo.sh/v1/heartbeats/{token}"
```

No `Authorization` header is needed—the 48-character `{token}` in the URL path authenticates the check-in. Only `GET` and `POST` requests are accepted (`HEAD` and other methods return `405`).

| Response code | Body / meaning |
| --- | --- |
| `202 Accepted` | `{"ok": true, "receivedAt": "<RFC3339 timestamp>"}` — check-in recorded. |
| `404 Not Found` | `{"error": "heartbeat_monitor_not_found"}` — invalid, deleted, or rotated token. |
| `402 Payment Required` | `{"error": "billing_required"}` — organization lacks active billing access. |
| `405 Method Not Allowed` | Method other than `GET` or `POST`. |

## Check-in examples

Send the check-in as the last step, so that it only happens when the job has succeeded. Keep the URL in a secret or environment variable, because anyone who has it can check in.

### Cron

`&&` skips the check-in when the job exits with an error:

```bash
0 2 * * * /usr/local/bin/nightly-billing-sync && curl -fsS -m 10 --retry 3 "https://ingest.orvo.sh/v1/heartbeats/{token}" > /dev/null
```

### GitHub Actions

A step only runs when the ones before it passed, so put this last:

```yaml
- name: Check in with Orvo
  run: curl -fsS -m 10 --retry 3 "${{ secrets.ORVO_HEARTBEAT_URL }}"
```

### Node.js

```js
await syncInvoices();

// A failed check-in shouldn't fail the job itself.
await fetch(process.env.ORVO_HEARTBEAT_URL, {
  method: 'POST',
  signal: AbortSignal.timeout(10_000)
}).catch(console.error);
```

### Choose an interval and grace period

Set the interval to the job's schedule, and the grace period to its longest normal run plus a few minutes. The check-in arrives when the job finishes, so a run that takes longer than usual also makes it late.

| Job | Expect every | Grace period |
| --- | --- | --- |
| Queue worker that checks in each minute | `1 minute` | `2 minutes` |
| Hourly import that takes up to 10 minutes | `1 hour` | `15 minutes` |
| Nightly backup that takes up to 40 minutes | `1 day` | `1 hour` |

Monitors use a fixed interval rather than a cron expression. For a job that only runs on weekdays, set the interval to its longest normal gap: `3 days` for one that runs Monday to Friday. You'll hear about a missed Tuesday run later than you would with a daily job.

## Create a heartbeat monitor

Open **Monitoring → Heartbeats** and click **Create heartbeat**:

- **Name:** `2–64` characters (for example `Nightly sync`).
- **Expect a heartbeat every:** `1 second` to `30 days` (default `5 minutes`; selectable in seconds, minutes, hours, or days).
- **With a grace period of:** `0 seconds` to `30 days` (default `2 minutes`).
- **How should we notify you?** Attach up to **20** email, Slack, or webhook notification destinations.

## Status lifecycle and incidents

Orvo evaluates active monitors every **1 minute**, and the Heartbeats UI auto-refreshes every **10 seconds**:

| Status | Detail label | Condition & incident behavior |
| --- | --- | --- |
| **Never received** | **Waiting for first heartbeat** | Newly created monitor before its first ping. **Does not open incidents** until after the first check-in arrives. |
| **Healthy** | **Healthy** | `now ≤ last_check_in_at + expected_interval`. |
| **Grace** | **Running late** | Past expected interval, within `+ grace_period`. Does not open an incident yet. |
| **Missed** | **Heartbeat missed** | Past `expected_interval + grace_period`. Opens a `critical` [Incident](/docs/product/incidents) and sends notifications. |
| **Paused** | **Monitoring paused** | Overdue evaluation paused. Pausing immediately resolves any open incident without queuing a recovery notification; incoming pings while paused still update `last_check_in_at`. |

When a check-in arrives for a **Missed** or **Grace** monitor, Orvo immediately marks it **Healthy**, resolves the open incident automatically, and queues recovery notifications.

## Inspect check-in history

- **List view:** Filter with **All**, **Healthy**, **Missed**, and **Paused** tabs (`15` per page). Each row menu includes **Copy URL**, **Pause** / **Resume**, **Edit**, and **Delete**.
- **Detail view:** Shows a live countdown to the next expected check-in or grace deadline, a **Send your first check-in** card until connected, an open-incident banner when overdue, the **Check-in history** bar chart across the last **30** expected intervals (**Received**, **Grace period**, **Missed**, **Waiting**), and the latest **12** merged check-in and incident activity items. Deleting a monitor resolves any open incident it created.

## Manage heartbeats from an assistant

- **Scout:** Every heartbeat detail page shows the header sparkle button (**Open Scout**), passing the monitor's current status, expected interval, grace period, last check-in timestamp, and open incident count. [Scout](/docs/product/scout) can inspect monitors and check-in history (`list_heartbeat_monitors`, `get_heartbeat_monitor`, `get_heartbeat_check_in_history`) and perform approval-gated actions: create `1–20` monitors, update configuration, pause/resume, delete, **regenerate the check-in secret** (`regenerate_heartbeat_monitor_secret`), and **send a test alert** (`send_heartbeat_monitor_test_alert`).
- **MCP:** The external [MCP server](/docs/integrations/mcp) exposes read-only `list_heartbeat_monitors`, `get_heartbeat_monitor`, and `get_heartbeat_check_in_history`.

## Troubleshooting

- **Monitor stays in "Waiting for first heartbeat" and never alerts.** Overdue monitoring begins only after the first check-in arrives. Send one `GET` or `POST` ping to activate the schedule.
- **`405 Method Not Allowed` from the check-in URL.** Switch `HEAD` or `PUT` health checks (common in some schedulers) to `GET` or `POST`.
- **`404 heartbeat_monitor_not_found`.** Check that you copied the current URL—regenerating a secret invalidates the previous token immediately.
- **`402 billing_required`.** Check your organization's billing status under Settings.
- **Monitor flips to Missed immediately after resuming.** Resuming evaluates against the stored `last_check_in_at`; trigger a check-in before or right after resuming a monitor that was paused longer than its interval.

## Next steps

- [Incidents](/docs/product/incidents): Inspect missed-heartbeat timelines and recovery events.
- [Alerts](/docs/product/alerts): Set up metric-based threshold alerts alongside cron heartbeats.
- [Monitor a cron job](/docs/guides/monitor-a-cron-job): End-to-end setup guide for scheduled tasks.
- [Email notifications](/docs/integrations/email): Configure recipients for missed and recovered alerts.
