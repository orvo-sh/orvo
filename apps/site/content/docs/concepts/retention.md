---
title: Retention
seoTitle: Telemetry data retention
description: How ClickHouse TTL retention, backdated event handling, trial/Pro quotas, and non-TTL operational records work.
updated: 2026-12-31
order: 5
previous: concepts/attributes
next: concepts/incidents
---

# Retention

Orvo retains raw telemetry in ClickHouse according to your plan's retention window while keeping operational records in Postgres outside that TTL.

## Plan retention and monthly ingest allowances

| Item | Pro & 14-day free trial |
| --- | --- |
| **Logs, traces, and metrics retention** | **30 days** |
| **Included monthly ingestion** | **150 GiB** (`$0.32/GiB` when ingest overage is enabled) |
| **Included Scout credits** | **1,200 credits** per billing period (`$1` per `1,000` overage credits when enabled) |

## How ClickHouse TTL works

- **Anchored to event timestamps:** On ingest flush, Orvo sets `expires_at = event_timestamp + retention_days` (for example `timestamp`, `start_time`, or metric `time`), **not** `received_at + retention_days`. You can see the exact `Expires at` timestamp on any record in [Logs](/docs/product/logs) under **Meta**.
- **Automatic deletion:** ClickHouse deletes expired partitions/rows from `logs_raw`, `traces_raw`, `metrics_raw`, and `trace_metrics_1m` using `TTL toDateTime(expires_at) DELETE`.
- **Backdated telemetry drops silently:** If incoming logs, spans, or metrics arrive with timestamps already older than the retention window (`expires_at <= received_at`), Orvo drops them during flush instead of writing expired rows.

## What does not expire at 30 days

Configuration and operational state stored in Postgres do **not** use the 30-day ClickHouse telemetry TTL:

- [Incidents](/docs/product/incidents) and incident event/notification timelines
- [Deployments](/docs/product/deployments)
- [Alert rules](/docs/product/alerts) and notification destinations
- [Heartbeat monitors](/docs/product/heartbeats) (monitor config; check-in history lives in ClickHouse `heartbeat_checkins`)
- [Custom dashboards](/docs/product/dashboards)
- [Scout](/docs/product/scout) conversations

Deleting a [Host](/docs/product/hosts) revokes its ingestion key immediately, while previously ingested host metrics stay queryable until their normal 30-day TTL expires.

## Retention vs. billing and quota stops

- **`402 billing_required`:** When a trial expires or subscription access becomes inactive, new OTLP and heartbeat ingestion stops immediately, while already-stored data stays readable until its normal TTL expires.
- **`402 billing_quota_exceeded`:** When monthly ingestion reaches `150 GiB` (or your configured ingest overage budget cap), new OTLP ingestion stops until the next billing period or until overage/budget is increased under **Settings → Billing & usage**.

## Next steps

- [Limits](/docs/reference/limits): Complete table of Orvo payload, query, dashboard, alert, and Scout limits.
- [Error codes](/docs/reference/error-codes): HTTP status codes and payloads returned by ingest endpoints.
- [Production best practices](/docs/guides/production-best-practices): Control noisy debug logs and high-cardinality telemetry volume.
