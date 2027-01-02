---
title: Limits
seoTitle: Plan, ingest, and query limits
description: Plan allowances, ingest payload caps, query bounds, alerting limits, and Scout and MCP quotas.
updated: 2026-12-31
order: 3
previous: reference/environment-variables
next: reference/error-codes
---

# Limits

These limits apply to Orvo Cloud and the default application configuration unless noted otherwise.

## Plan, retention, and billing

| Item | Pro & 14-day trial |
| --- | --- |
| **Price** | `$49/month` after `14`-day trial |
| **Telemetry retention** | `30` days for logs, metrics, and traces (ClickHouse TTL from event timestamp) |
| **Included monthly ingestion** | `150 GiB` (`$0.32/GiB` when ingest overage is enabled) |
| **Included Scout credits** | `1,200` credits per billing period (`$1` per `1,000` credits when overage is enabled) |

## Ingestion payloads

| Surface | Limit |
| --- | --- |
| **OTLP HTTP (`POST /v1/logs`, `/v1/traces`, `/v1/metrics`)** | `10 MiB` (`10,485,760` bytes) on raw body and each decompressed `gzip` layer; max `4` stacked `gzip` layers |
| **Deployments (`POST /v1/deployments`)** | `64 KiB` (`65,536` bytes) raw JSON; `service` `128` chars, `environment` `64` chars, `version` `128` chars, `commitSha` `64` chars, `commitMessage` `1,000` chars, URLs `512` bytes, `idempotencyKey` `255` chars |

## Queries, lists, and Service map

| Surface | Limit |
| --- | --- |
| **Logs & Traces queries** | `500` rows max per API request (`250` per UI scroll page); `50` filter conditions max per query |
| **Metrics & trend buckets** | `240` time buckets max (`24–120` auto-sized in UI); `100` metrics max in catalog |
| **Service map** | `50` instrumented services, `50` external dependencies, and `100` edges per query |
| **Incidents & Deployments lists** | `500` incidents max; `100` deployments max per API request (`15` per UI page) |

## Custom dashboards

| Item | Limit |
| --- | --- |
| **Saved dashboards per app** | `10` |
| **Pinned dashboards per user per app** | `5` |
| **Panels per dashboard** | `100` |
| **Series / rows per panel** | `8` (`60` buckets on time series; `50` log rows on Logs panel) |
| **Field lengths & editor** | Dashboard name `1–120`, description `0–500`, panel title `1–120`, Text panel `10,000` chars; `50` undo steps; abandoned drafts deleted after `24` hours |

## Alerts, Heartbeats, and Notifications

| Surface | Limit |
| --- | --- |
| **Alert rules** | `50` destinations per rule; `20` custom attribute filter keys; `50` include/exclude values per scope; `1–1,440` min evaluation window; `1–10,080` min re-notify |
| **Heartbeat monitors** | `20` destinations per monitor; `1s–30d` expected interval; `0s–30d` grace period; `20` monitors per bulk create; `30` intervals in history chart |
| **Email destinations** | `5` recipients max (`320` chars each); name `2–64` chars |
| **Webhook destinations** | URL `2,048` chars; `20` custom headers max (key `1–100`, value `1–1,000`); `5s` timeout; `16 KiB` response header cap; retries at `1m`, `5m`, `15m` |

## Scout, Find, MCP, and Auth

| Surface | Limit |
| --- | --- |
| **Uploads & attachments** | `10 MiB` (`10,485,760` bytes) per file; `5` attachments max per Scout message |
| **Scout execution** | `12` tool steps max per turn; `120,000`-char tool output budget per run; `40`-message (`100,000`-char) history window; `12` metadata keys (`500` chars each) |
| **Find (`F`) Scout navigation** | `10` requests per `60` seconds per user; max `120`-char query |
| **MCP server (`POST /api/mcp`)** | `80,000`-char serialized JSON response cap; `25` rows max on list/search tools (`20` default, `10` for deployments); `60` metric buckets max (`30` default) |
| **Auth rate limits** | Password reset: `3` requests per `60s`; email verification OTP: `1` request per `120s` |

## Next steps

- [Retention](/docs/concepts/retention): How ClickHouse event-timestamp TTL works.
- [Error codes](/docs/reference/error-codes): Error responses returned when limits are exceeded.
- [API](/docs/reference/api): Endpoint payload validation and status codes.
