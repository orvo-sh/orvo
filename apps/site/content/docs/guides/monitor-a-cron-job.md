---
title: Monitor a cron job
seoTitle: How to monitor a cron job with heartbeats
description: Set up an Orvo Heartbeat monitor, ping it with GET or POST on job success, and verify recovery.
updated: 2026-12-31
order: 4
previous: guides/find-the-root-cause-of-an-error
next: guides/track-a-deployment
---

# Monitor a cron job

Traces and threshold alerts catch failing requests, not jobs that never ran. Use [Heartbeats](/docs/product/heartbeats) to verify cron jobs, queue pollers, backups, and billing syncs check in on schedule.

## 1. Create the heartbeat monitor

Open **Monitoring → Heartbeats**, click **Create heartbeat**, and configure:

- **Name:** `2–64` characters describing the job (for example `Nightly billing sync`).
- **Expect a heartbeat every:** Your real schedule (`1 second` to `30 days`; default `5 minutes`).
- **With a grace period of:** Buffer for queue delay and job runtime variance (`0 seconds` to `30 days`; default `2 minutes`).
- **How should we notify you?** Select up to `20` email, Slack, or webhook destinations.

## 2. Ping the check-in URL only when the job succeeds

Open the monitor (or its `⋯` row menu) and click **Copy check-in URL** (`https://ingest.orvo.sh/v1/heartbeats/{token}`).

Wrap your cron command with `&&` so the ping runs only if the job exits `0`:

```bash
0 2 * * * /usr/local/bin/nightly-billing-sync && curl -fsS -X POST "https://ingest.orvo.sh/v1/heartbeats/YOUR_HEARTBEAT_TOKEN" >/dev/null
```

- **Accepted HTTP methods:** `GET` and `POST` only (no `Authorization` header needed; `HEAD` and other methods return `405 Method Not Allowed`).
- **Success response:** `202 Accepted` with `{"ok": true, "receivedAt": "<RFC3339>"}`.

## 3. Send one initial check-in to activate monitoring

:::info
A newly created monitor stays in **Waiting for first heartbeat** and **does not open incidents** until after Orvo receives its first check-in. Run your cron job once (or send a manual `POST`) right after creating the monitor so overdue tracking becomes active.
:::

## 4. Verify status transitions and recovery

Once the first check-in arrives, Orvo evaluates the monitor every **1 minute**:

- **Healthy:** Last check-in is within `expected_interval`.
- **Running late (`Grace`):** Past `expected_interval`, still within `+ grace_period` (no incident yet).
- **Heartbeat missed (`Missed`):** Past `expected_interval + grace_period`. Orvo always opens a `critical` [Incident](/docs/product/incidents) and notifies attached destinations.
- **Auto-recovery:** The next `GET`/`POST` ping marks the monitor **Healthy**, resolves the open incident automatically, and sends recovery notifications.
- **Planned maintenance:** Click **Pause** before maintenance (pausing resolves any open incident immediately without a recovery alert) and ping right around **Resume** so the job does not evaluate as overdue against an old timestamp.

## Next steps

- [Heartbeats](/docs/product/heartbeats): Full check-in API codes, 30-bucket history chart, and Scout actions.
- [Incidents](/docs/product/incidents): Review missed-heartbeat timelines and notifications.
- [Webhooks](/docs/integrations/webhooks): Inspect `heartbeat.missed` and `heartbeat.recovered` JSON payloads.
