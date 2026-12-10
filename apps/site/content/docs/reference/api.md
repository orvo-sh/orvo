---
title: API
description: Reference for the Orvo HTTP API.
order: 1
previous: integrations/mcp
next: reference/environment-variables
---

# API

Orvo accepts telemetry through the OpenTelemetry Protocol (OTLP) over HTTP, along with dedicated endpoints for deployment tracking and heartbeat check-ins.

## Ingest endpoints

Orvo's ingest service (`https://ingest.orvo.sh` on Orvo Cloud, or your self-hosted `INGEST_BASE_URL`) exposes:

- `POST /v1/logs` — OTLP HTTP logs
- `POST /v1/traces` — OTLP HTTP traces
- `POST /v1/metrics` — OTLP HTTP metrics
- `POST /v1/deployments` — Record or update a deployment
- `GET | POST /v1/heartbeats/{token}` — Heartbeat check-ins
- `GET /health` and `GET /ready` — Service health checks

## Authentication

Logs, traces, metrics, and deployment ingestion use an app ingestion key as a bearer token:

```http
Authorization: Bearer YOUR_INGESTION_KEY
```

Heartbeat check-ins are authenticated by the secret token embedded in the URL itself.

## OTLP ingestion

The ingest service accepts standard OTLP HTTP payloads over `application/x-protobuf` and `application/json` (including gzip-compressed bodies) and returns `202 Accepted` with the standard OTLP response for the exported signal.

## Deployments API (`POST /v1/deployments`)

Record a new deployment or update an existing deployment's status idempotently.

### Headers

| Header | Required | Description |
| --- | --- | --- |
| `Authorization` | Yes | `Bearer YOUR_INGESTION_KEY` |
| `Content-Type` | Yes | `application/json` |
| `Idempotency-Key` | No | Caller-provided key (max 255 chars) for safe retries and status transitions. When omitted, Orvo derives a deterministic key from `(service, environment, version, commitSha)`. |

### Request body

Maximum request body size is **64 KiB**.

| Field | Type | Required | Constraints / Notes |
| --- | --- | --- | --- |
| `service` | `string` | Yes | 1–128 chars; should match your telemetry `service.name` |
| `environment` | `string` | Yes | 1–64 chars; should match `deployment.environment` |
| `version` | `string` | Yes | 1–128 chars (e.g., `v2.14.3` or build ID) |
| `commitSha` | `string` | No | Max 64 chars (auto-populated by `orvo-sh/deploy-action`) |
| `commitMessage` | `string` | No | Max 1,000 chars |
| `repositoryUrl` | `string` | No | Valid `http://` or `https://` URL, max 512 chars |
| `author` | `string` | No | Display name, handle, or email, max 128 chars |
| `authorAvatarUrl` | `string` | No | Valid `https://` URL, max 512 chars |
| `status` | `string` | No | `in_progress`, `success` (default), `failed`, or `rolled_back` |
| `deployedAt` | `string` | No | RFC3339 timestamp (defaults to server receipt time; cannot be >24h in the future) |
| `idempotencyKey` | `string` | No | Body fallback if the `Idempotency-Key` header is omitted |

### Sample requests (cURL)

**Minimal deployment:**

```bash
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3"
  }'
```

**Full metadata deployment:**

```bash
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: deploy-20261210-1430" \
  -d '{
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3",
    "commitSha": "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    "commitMessage": "fix: pool timeout on payment retries",
    "repositoryUrl": "https://github.com/acme/checkout",
    "author": "Alex Rivera",
    "authorAvatarUrl": "https://avatars.githubusercontent.com/u/12345?v=4",
    "status": "success",
    "deployedAt": "2026-12-10T14:30:00Z"
  }'
```

**Two-step lifecycle (`in_progress` → `success` / `failed`):**

```bash
# 1. Before deploy starts (returns 201 Created)
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: release-9482" \
  -d '{"service":"checkout-api","environment":"production","version":"v2.14.3","status":"in_progress"}'

# 2. After deploy completes (same Idempotency-Key returns 200 OK and updates status)
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: release-9482" \
  -d '{"service":"checkout-api","environment":"production","version":"v2.14.3","status":"success"}'
```

### Responses

- **`201 Created`** when a new deployment record is inserted (`"created": true`).
- **`200 OK`** when an existing record matching `(app_id, idempotency_key)` is replayed or updated (`"created": false`).

```json
{
  "id": "dep_01je8k9v7m3p2x8r6q4n1z5w0y",
  "service": "checkout-api",
  "environment": "production",
  "version": "v2.14.3",
  "status": "success",
  "deployedAt": "2026-12-10T14:30:00Z",
  "created": true
}
```

## Error handling

See [Error codes](/docs/reference/error-codes) for the identifiers returned when ingestion fails (`invalid_ingestion_key`, `ingestion_key_not_found`, `malformed_payload`, `payload_too_large`).

## Related pages

- [Deployments](/docs/product/deployments)
- [GitHub integration](/docs/integrations/github)
- [Environment variables](/docs/reference/environment-variables)
- [OpenTelemetry overview](/docs/opentelemetry/overview)
