---
title: Error codes
seoTitle: Ingest and API error codes
description: HTTP status codes and error payloads returned by Orvo ingest and app API endpoints.
updated: 2026-12-31
order: 4
previous: reference/limits
next: undefined
---

# Error codes

Orvo's ingest service returns JSON error bodies in the shape `{"error": "<code>"}` (alongside an `X-Request-Id` response header), except `405 Method Not Allowed`, which returns an empty body.

## Ingest service error codes (`https://ingest.orvo.sh`)

| Code | HTTP status | When it happens | How to fix |
| --- | --- | --- | --- |
| `invalid_ingestion_key` | `401` | `Authorization` header is missing, does not start with `Bearer `, or has an empty token. | Send `Authorization: Bearer YOUR_INGESTION_KEY`. |
| `ingestion_key_not_found` | `401` | The bearer token does not match any active ingestion key (invalid, deleted, or revoked). | Copy an active key from **Settings → Ingestion keys** (or re-enroll a deleted host). |
| `malformed_payload` | `400` | Invalid OTLP protobuf/JSON body, corrupt `gzip` stream, or `POST /v1/deployments` JSON/validation failure (`authorAvatarUrl` not `https://`, `deployedAt` >24h in future, field too long). | Verify `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf`, valid JSON/gzip, and deployment field constraints. |
| `unsupported_content_type` | `415` | OTLP `Content-Type` is neither `application/x-protobuf` nor `application/json`. | Send `application/x-protobuf` (default) or `application/json`. |
| `unsupported_content_encoding` | `415` | `Content-Encoding` is neither `identity` nor `gzip`, or more than `4` stacked `gzip` layers were sent. | Use standard single-layer `gzip` or uncompressed payloads. |
| `payload_too_large` | `413` | Request body (raw or per decompressed `gzip` layer) exceeded `10 MiB` on OTLP, or `64 KiB` on `/v1/deployments`. | Reduce batch sizes or split oversized payloads. |
| `heartbeat_monitor_not_found` | `404` | The `{token}` in `/v1/heartbeats/{token}` is unknown, deleted, or rotated. | Copy the current check-in URL from **Monitoring → Heartbeats**. |
| `billing_required` | `402` | Organization trial expired or billing access is inactive (applies to OTLP and heartbeats). | Update billing under **Settings → Billing & usage**. |
| `billing_quota_exceeded` | `402` | Monthly ingestion reached the plan allowance and overage is disabled or capped (OTLP only). | Enable ingest overage or raise the budget under **Settings → Billing & usage**. |
| `queue_unavailable` | `503` | Ingest worker queues are full or shutting down. | Rely on OTel SDK / Collector retry backoff. |
| `internal` | `500` | Unexpected server error during ingestion. | Retry with backoff and check service logs if self-hosted. |

*(Sending an unsupported HTTP verb such as `HEAD` to `/v1/heartbeats/{token}` or `GET` to `/v1/logs` returns `405 Method Not Allowed` with an empty body.)*

## App API errors (`https://app.orvo.sh`)

| Endpoint | Status & format | Meaning |
| --- | --- | --- |
| `POST /api/mcp` | `401` `{"error": "invalid_token", "error_description": "..."}` (`WWW-Authenticate`) · `403 Forbidden` | Missing/expired/revoked OAuth token, or cross-origin browser `Origin` rejected. |
| `POST /api/agent/enroll` | `400` `{"error": "<message>"}` | Invalid JSON or expired/already-used single-use host enrollment token (`15`-minute TTL). |
| `POST /api/chat` | `400` / `401` / `402` / `404` / `503` | Invalid attachment/context, exhausted Scout credits (`402`), missing live editor (`404`), or unconfigured model (`503`). |
| `POST /api/uploads` | `400` / `401` / `403` / `413` / `415` `{"message": "..."}` | Unauthorized upload, disallowed MIME type, or file >`10 MiB`. |
| `/api/integrations/slack/*` | `400` / `401` plain text | Invalid Slack request signature (`5`-minute replay window) or malformed payload. |

## Next steps

- [API](/docs/reference/api): Endpoint methods, headers, and response payloads.
- [Verify your setup](/docs/getting-started/verify-your-setup): Diagnose ingestion errors step by step.
- [Limits](/docs/reference/limits): Review payload and quota thresholds.
