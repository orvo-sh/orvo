---
title: Verify your setup
seoTitle: Verify your OpenTelemetry setup
description: Confirm ingestion, OpenTelemetry resource conventions, trace correlation, and error responses in Orvo.
updated: 2026-12-31
order: 3
previous: getting-started/send-your-first-telemetry
next: getting-started/your-first-investigation
---

# Verify your setup

Trigger a few HTTP requests against your instrumented service, wait ~5 seconds for batch flushing, and walk through this checklist to confirm everything is wired properly.

## Verification checklist

1. **Overview & ingestion key:** The **Start sending telemetry** onboarding banner on **Overview** disappears once telemetry arrives, and **Settings → Ingestion keys** updates the key's **Last used** timestamp.
2. **Traces (`Telemetry → Traces`):** Open a request row and confirm:
   - The root span is `Kind: Server` with `http.request.method` (or `http.method`), a templated `http.route` (such as `/orders/:id` rather than raw IDs), and numeric `http.response.status_code` (or `http.status_code`).
   - **Service** matches `service.name`, **Environment** matches `deployment.environment.name` (falling back to `deployment.environment`), and `service.version` is present in **Resource attributes** if configured.
3. **Logs (`Telemetry → Logs`):** Confirm logs show the expected `service`, `environment`, and `status` (severity). Click a log emitted during an HTTP request and confirm a clickable **Trace** link appears under **Meta**. (Note: `TraceId` is an OTLP top-level log field, not a custom `trace_id` attribute.)
4. **Metrics (`Telemetry → Metrics`):** Confirm `$request.count`, `$request.error_rate`, and `$request.duration` appear automatically from `Server` spans alongside any custom OTLP `Sum`, `Gauge`, or `Histogram` metrics.
5. **Service map:** If one service calls another, verify both nodes and the connecting edge appear in **Service map** (confirming W3C `traceparent` context propagation), along with database, queue, or external API nodes.
6. **Alerts & notifications:** Open **Monitoring → Alerts** to review the two default rules (**High error rate** and **Slow requests**), add a destination under **Settings → Notification destinations**, and run **Test destination**.

## Troubleshooting ingest and missing signals

| Symptom or HTTP error | Cause | Fix |
| --- | --- | --- |
| `401 invalid_ingestion_key` | Missing `Authorization` header, missing `Bearer ` prefix, or empty token. | Send `Authorization: Bearer YOUR_INGESTION_KEY` (`OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer ..."`). |
| `401 ingestion_key_not_found` | Key is invalid, deleted, revoked (for example from deleting a host), or belongs to another app. | Copy an active key from **Settings → Ingestion keys**. |
| `400 malformed_payload` | Invalid OTLP protobuf/JSON body, corrupt gzip stream, or invalid deployment fields. | Confirm `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` (or valid OTLP JSON) and valid timestamps. |
| `402 billing_required` / `billing_quota_exceeded` | Trial/subscription inactive (`billing_required`) or monthly ingest cap reached without overage (`billing_quota_exceeded`). | Check **Settings → Billing & usage**. |
| `413 payload_too_large` | Body (raw or decompressed gzip) exceeded `10 MiB` (`64 KiB` for `/v1/deployments`). | Reduce batch size (`OTEL_BSP_MAX_EXPORT_BATCH_SIZE`) or split payloads. |
| `415 unsupported_content_type` / `unsupported_content_encoding` | Unsupported `Content-Type`, non-`gzip` encoding, or >`4` stacked gzip layers. | Use `application/x-protobuf` or `application/json` with standard `gzip` or no compression. |
| `503 queue_unavailable` | Ingest buffer queue is temporarily saturated or shutting down. | Rely on OTel SDK exponential retry backoff. |
| Connection refused on port `4317` | Exporter defaulted to OTLP gRPC (`4317`). | Set `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` and `https://ingest.orvo.sh`, or send gRPC to an [OpenTelemetry Collector](/docs/opentelemetry/collector). |
| Traces arrive, logs are missing | `console.log` / stdout is not bridged to OTLP logs, or worker exited before flushing. | Configure a logger bridge (Pino, Winston, `slog`, Python `logging`, etc.) and call `shutdown()` on exit. |
| Metric returns `202` but is missing | Metric used `ExponentialHistogram` or `Summary`. | Configure your SDK to emit `Sum`, `Gauge`, or explicit-bucket `Histogram`. |
| Records missing immediately after `202` | Event timestamps are older than your retention window (`30` days on Pro). | Fix system clock skew or replay timestamps within retention; expired records drop on flush. |

## Next steps

- [Your first investigation](/docs/getting-started/your-first-investigation): Walk through a real debugging session across Orvo.
- [Attributes](/docs/concepts/attributes): Understand `resource.*`, `scope.*`, `attribute.*`, and `span.*` prefixes.
- [Error codes](/docs/reference/error-codes): Full list of ingest and app API error codes.
- [Service map](/docs/product/service-map): Inspect upstream/downstream dependencies and jump to traces.
