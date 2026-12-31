---
title: API
seoTitle: HTTP ingest API reference
description: HTTP ingest endpoints, headers, payload limits, idempotency rules, and response formats for Orvo.
updated: 2026-12-31
order: 1
previous: integrations/mcp
next: reference/environment-variables
---

# API

Orvo's ingest service exposes HTTP endpoints at `https://ingest.orvo.sh` (or your self-hosted ingest URL).

## Endpoints

| Method & path | Auth | Purpose |
| --- | --- | --- |
| `POST /v1/logs` | `Authorization: Bearer <INGESTION_KEY>` | Ingest OTLP logs |
| `POST /v1/traces` | `Authorization: Bearer <INGESTION_KEY>` | Ingest OTLP spans |
| `POST /v1/metrics` | `Authorization: Bearer <INGESTION_KEY>` | Ingest OTLP metrics (`Sum`, `Gauge`, explicit `Histogram`) |
| `POST /v1/deployments` | `Authorization: Bearer <INGESTION_KEY>` | Record or update a CI/CD deployment |
| `GET \| POST /v1/heartbeats/{token}` | Secret `{token}` in URL path | Record a scheduled-job heartbeat check-in |
| `GET /health`, `GET /ready` | None | Service health and readiness checks (`200 OK`, `{"ok": true}`) |

Every response includes an `X-Request-Id` header and permissive CORS headers. Unsupported HTTP methods return `405 Method Not Allowed` with an empty body; all JSON errors return `{"error": "<code>"}`.

## OTLP endpoints (`/v1/logs`, `/v1/traces`, `/v1/metrics`)

- **Protocol:** OTLP HTTP only (no gRPC).
- **Authentication:** `Authorization: Bearer YOUR_INGESTION_KEY`.
- **Content-Type:** `application/x-protobuf` (default when `Content-Type` is omitted) or `application/json`.
- **Content-Encoding:** `identity` (none) or `gzip` (up to `4` stacked gzip layers).
- **Max body size:** `10 MiB` (`10,485,760` bytes), enforced on both the raw request body and each decompressed gzip layer.
- **Success response:** `202 Accepted` with an empty OTLP export response in the matching content type.
- **Billing enforcement:** Checks organization billing access and monthly ingest quota (`402 billing_required` or `402 billing_quota_exceeded`).

## Deployments (`POST /v1/deployments`)

Record a deployment or update an `in_progress` marker using raw JSON (up to `64 KiB`; `gzip` is not supported on this endpoint, and billing state is not checked):

```bash
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: deploy-checkout-api-v2.14.3" \
  -d '{
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3",
    "commitSha": "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    "commitMessage": "fix: pool timeout on payment retries",
    "repositoryUrl": "https://github.com/acme/checkout",
    "author": "Alex Rivera",
    "authorAvatarUrl": "https://avatars.githubusercontent.com/u/12345?v=4",
    "status": "success"
  }'
```

### Request fields

| Field | Requirement & validation |
| --- | --- |
| `service` | Required, `1–128` chars. Match your OTel `service.name`. |
| `environment` | Required, `1–64` chars. Match your OTel `deployment.environment.name` (or fallback `deployment.environment`). |
| `version` | Required, `1–128` chars. |
| `status` | Optional: `in_progress`, `success` (default), `failed`, `rolled_back`. |
| `commitSha` | Optional, up to `64` chars. |
| `commitMessage` | Optional, up to `1,000` chars. |
| `repositoryUrl` | Optional `http://` or `https://` URL, up to `512` bytes. |
| `author` | Optional, up to `128` chars. |
| `authorAvatarUrl` | Optional **`https://` only** URL, up to `512` bytes. |
| `deployedAt` | Optional RFC3339 timestamp (default server time; rejected if >`24` hours in the future). |
| `idempotencyKey` | Optional, up to `255` chars (HTTP `Idempotency-Key` header takes precedence over JSON body). |

### Response and idempotency

- Returns `201 Created` (`"created": true`) on insert or `200 OK` (`"created": false`) when an existing `(app_id, idempotency_key)` record is updated:

```json
{
  "id": "dep_01...",
  "service": "checkout-api",
  "environment": "production",
  "version": "v2.14.3",
  "status": "success",
  "deployedAt": "2026-12-11T12:00:00Z",
  "created": true
}
```

- If `Idempotency-Key` is omitted, Orvo derives one automatically from `sha256(service, environment, version, commitSha)`. Updating an existing record overwrites `status` and fills newly provided non-empty optional fields without changing `service`, `environment`, or `version`.

## Heartbeats (`GET | POST /v1/heartbeats/{token}`)

- No `Authorization` header is accepted or required; the secret `{token}` in the path authenticates the monitor.
- Only `GET` and `POST` are accepted (`HEAD` and other methods return `405`).
- Returns `202 Accepted`:

```json
{
  "ok": true,
  "receivedAt": "2026-12-11T12:00:00Z"
}
```

- Returns `404 {"error": "heartbeat_monitor_not_found"}` for unknown or rotated tokens, and `402 {"error": "billing_required"}` when billing access is inactive.

## Next steps

- [Error codes](/docs/reference/error-codes): Every ingest and app API error code and how to fix it.
- [Limits](/docs/reference/limits): Payload, query, retention, and plan limits.
- [MCP](/docs/integrations/mcp): Query telemetry programmatically over OAuth at `https://app.orvo.sh/api/mcp`.
