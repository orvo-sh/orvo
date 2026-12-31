---
title: OpenTelemetry overview
seoTitle: OpenTelemetry OTLP endpoints and conventions
description: OTLP HTTP endpoints, headers, supported metric types, and resource/span conventions for Orvo.
updated: 2026-12-31
order: 1
previous: product/scout
next: opentelemetry/nodejs
---

# OpenTelemetry overview

Orvo ingests OpenTelemetry signals natively over **OTLP HTTP** without proprietary SDK wrappers. Configure any OpenTelemetry SDK or the OpenTelemetry Collector with your app's ingestion key and point it at `https://ingest.orvo.sh`.

## OTLP HTTP ingest contract

| Requirement | Specification |
| --- | --- |
| **Protocol** | **OTLP HTTP only** (`http/protobuf` or `http/json`). Direct OTLP gRPC (`4317`) is not supported by Orvo ingest—send gRPC telemetry through the [OpenTelemetry Collector](/docs/opentelemetry/collector) instead. |
| **Endpoints** | `POST https://ingest.orvo.sh/v1/traces`, `POST https://ingest.orvo.sh/v1/logs`, `POST https://ingest.orvo.sh/v1/metrics` |
| **Authentication** | `Authorization: Bearer YOUR_INGESTION_KEY` |
| **Content-Type** | `application/x-protobuf` (default if omitted) or `application/json` |
| **Compression** | `Content-Encoding: identity` or `gzip` (up to `4` stacked gzip layers) |
| **Max payload size** | `10 MiB` enforced on both the raw body and each decompressed gzip layer |
| **Response** | `202 Accepted` (flushed to ClickHouse in ~`5` seconds) |

## Standard environment variables

Most OpenTelemetry SDKs read these variables automatically:

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
```

:::info
Always set `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf`. Several OpenTelemetry SDKs (including .NET and older defaults) export over gRPC unless explicitly set to `http/protobuf`.
:::

## Resource, span, and metric conventions

- **Resource attributes:** Always set `service.name` and `deployment.environment.name` (Orvo also falls back to legacy `deployment.environment`). Set `service.version` to your immutable build ID or Git commit SHA for [Deployment](/docs/product/deployments) telemetry matching.
- **HTTP `Server` spans (`kind = 2`):** Orvo computes `$request.count`, `$request.error_count`, `$request.error_rate`, and `$request.duration` automatically from `Server` spans, and derives clean route names and endpoint tables from `http.request.method`, templated `http.route`, and numeric `http.response.status_code` (legacy `http.method`/`http.status_code` are also supported). Mark 5xx failures as span errors; leave normal 4xx client responses unset.
- **Context propagation:** Propagate W3C Trace Context (`traceparent`) across HTTP, RPC, and queue boundaries so [Traces](/docs/product/traces) and [Service map](/docs/product/service-map) connect upstream and downstream calls.
- **Supported metric types:** Orvo ingests `Sum` (`delta` and `cumulative`), `Gauge`, and explicit-bucket `Histogram` instruments. **`ExponentialHistogram` and `Summary` metrics are silently dropped at ingest** (`202 Accepted` with zero stored points).

## Choose your setup guide

| Runtime / tool | Recommended approach |
| --- | --- |
| [Node.js](/docs/opentelemetry/nodejs) | `@opentelemetry/sdk-node` + `@opentelemetry/auto-instrumentations-node` + `otlp-proto` exporters |
| [Go](/docs/opentelemetry/go) | `otlptracehttp`, `otlpmetrichttp`, `otlploghttp`, and `otelslog` bridge |
| [Python](/docs/opentelemetry/python) | `opentelemetry-instrument` zero-code agent or explicit `proto.http` SDK providers |
| [Java](/docs/opentelemetry/java) | `opentelemetry-javaagent.jar` with `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` |
| [.NET](/docs/opentelemetry/dotnet) | `OpenTelemetry.Exporter.OpenTelemetryProtocol` with `http/protobuf` |
| [Rust](/docs/opentelemetry/rust) | `opentelemetry-otlp` (`http-proto` + `reqwest-client`) + `opentelemetry-appender-tracing` |
| [Collector](/docs/opentelemetry/collector) | Receive gRPC (`4317`) or HTTP (`4318`) locally and export via `otlphttp/orvo` |

## Next steps

- [Send your first telemetry](/docs/getting-started/send-your-first-telemetry): Run a fast `curl` test and Node.js quickstart.
- [Verify your setup](/docs/getting-started/verify-your-setup): Confirm attributes, trace correlation, and status codes.
- [Product overview](/docs/product/overview): Explore how Orvo visualizes traces, logs, metrics, and service maps.
