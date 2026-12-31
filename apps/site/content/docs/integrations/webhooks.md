---
title: Webhooks
seoTitle: Webhook alert notifications
description: Send alert, heartbeat, and test JSON payloads to external HTTPS endpoints with custom headers and retries.
updated: 2026-12-31
order: 3
previous: integrations/email
next: integrations/github
---

# Webhooks

Use webhook notification destinations to deliver signed/authenticated JSON `POST` payloads to PagerDuty, Opsgenie, incident bots, or internal automation when alerts breach or heartbeats miss.

## Configure a webhook destination

1. Open **Settings → Notification destinations** and click **Add destination**.
2. Choose **Webhook**, enter a **Name** (`2–64` characters), and provide your endpoint URL (up to `2,048` characters; `https://` strongly recommended, `http://` allowed, embedded URL `user:pass@` credentials rejected).
3. Optionally add up to **20** custom headers (key `1–100` chars, value `1–1,000` chars—encrypted at rest). `content-type: application/json` is sent by default unless overridden.
4. Save, then open the row menu and click **Test destination**.
5. Attach the destination to rules in [Alerts](/docs/product/alerts) or monitors in [Heartbeats](/docs/product/heartbeats).

## Delivery, security, and retry rules

| Behavior | Exact rule |
| --- | --- |
| **SSRF protection** | DNS resolves upfront; **every** resolved IPv4/IPv6 address must be publicly routable (loopback, RFC1918 private ranges, link-local, CGNAT, and non-global IPv6 are blocked). |
| **No redirects** | `3xx` responses are **not** followed and fail delivery with `"Webhook redirects are not supported. Use the final URL."` |
| **Timeout & response** | **5-second** (`5,000 ms`) request timeout; any `2xx` status succeeds; max `16 KiB` response headers; response body is ignored. |
| **Forbidden custom headers** | Cannot override `connection`, `content-length`, `expect`, `forwarded`, `host`, `keep-alive`, `te`, `trailer`, `transfer-encoding`, `upgrade`, `proxy-*`, or `x-forwarded-*`. |
| **Retries** | Alert and heartbeat deliveries retry after **1m**, **5m**, and **15m** (`4` total attempts). **Test destination** runs once synchronously with no retries. |

## Payload schemas

### Alert events (`alert.opened`, `alert.renotified`, `alert.resolved`)

```json
{
  "type": "alert.opened",
  "timestamp": "2026-12-11T12:00:00.000Z",
  "app": { "id": "app_...", "name": "Checkout" },
  "rule": {
    "id": "alrt_...",
    "name": "High error rate",
    "metricName": "$request.error_rate",
    "metricAggregation": "avg",
    "metricUnit": "%",
    "comparator": "gt",
    "threshold": 5,
    "windowMinutes": 5
  },
  "incident": {
    "id": "inc_...",
    "url": "https://app.orvo.sh/a/app_.../incidents/inc_...",
    "entity": { "type": "app", "id": "app_...", "name": null }
  },
  "evaluation": {
    "windowStartAt": "2026-12-11T11:55:00.000Z",
    "windowEndAt": "2026-12-11T12:00:00.000Z",
    "observedValue": 8.42
  },
  "recentDeployment": {
    "id": "dep_...",
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3",
    "commitSha": "9f82c1a4...",
    "author": "Alex Rivera",
    "deployedAt": "2026-12-11T11:40:00.000Z",
    "url": "https://app.orvo.sh/a/app_.../deployments/dep_..."
  }
}
```

`recentDeployment` is included on `alert.opened` only when a deployment was recorded within the preceding `2` hours.

### Heartbeat events (`heartbeat.missed`, `heartbeat.recovered`)

```json
{
  "type": "heartbeat.missed",
  "timestamp": "2026-12-11T12:00:00.000Z",
  "app": { "id": "app_...", "name": "Checkout" },
  "incident": {
    "id": "inc_...",
    "url": "https://app.orvo.sh/a/app_.../incidents/inc_..."
  },
  "heartbeat": {
    "id": "hb_...",
    "name": "Nightly sync",
    "expectedEverySeconds": 300,
    "graceSeconds": 120,
    "lastCheckInAt": "2026-12-11T11:52:00.000Z",
    "status": "missed",
    "pingUrl": "https://ingest.orvo.sh/v1/heartbeats/..."
  }
}
```

### Destination test (`destination.test`)

```json
{
  "type": "destination.test",
  "timestamp": "2026-12-11T12:00:00.000Z",
  "appId": "app_...",
  "app": { "id": "app_...", "name": "Checkout" },
  "destination": {
    "id": "dest_...",
    "name": "On-call webhook",
    "kind": "webhook"
  }
}
```

*(A test triggered from a heartbeat monitor via Scout sends `type: "destination.test"` with a `heartbeat` object instead of `destination`.)*

## Troubleshooting

- **"Webhook redirects are not supported. Use the final URL."** Update the destination URL directly to the final destination without HTTP `301`/`302`/`307`/`308` redirects.
- **Delivery fails on internal/staging hosts.** Orvo blocks private, loopback, and non-public IP addresses for SSRF protection; expose a public HTTPS endpoint.
- **Delivery times out.** Respond with a `2xx` status within `5` seconds (acknowledge immediately and process downstream work asynchronously).

## Next steps

- [Alerts](/docs/product/alerts): Attach webhook destinations to metric threshold rules.
- [Heartbeats](/docs/product/heartbeats): Route missed-heartbeat events to webhooks.
- [Slack](/docs/integrations/slack) · [Email](/docs/integrations/email): Configure Slack and email notifications.
