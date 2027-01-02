---
title: OpenTelemetry overview
seoTitle: Send OpenTelemetry traces, metrics, and logs to Orvo
description: Choose a language or framework guide, configure Orvo's OTLP HTTP endpoints, and decide when to deploy an OpenTelemetry Collector.
updated: 2027-01-01
order: 1
previous: product/scout
---

# OpenTelemetry with Orvo

[OpenTelemetry](https://opentelemetry.io/docs/what-is-opentelemetry/) provides APIs, SDKs, and instrumentation libraries for collecting application telemetry. Orvo accepts the standard OpenTelemetry Protocol (OTLP), so you can use those libraries and export to Orvo without an Orvo-specific application SDK.

- [Traces](/docs/product/traces) show the operations that made up a request or job. Each operation is a span with a duration and attributes.
- [Metrics](/docs/product/metrics) show how measurements such as request volume and latency change over time.
- [Logs](/docs/product/logs) record individual events. A log emitted through an OpenTelemetry bridge while a span is active can include its trace and span IDs, so you can open the matching trace.

## Choose your language or framework

Start with a language guide for a CLI, a standalone worker, or a custom server. Pick a framework guide when you want the startup sequence, middleware, and runtime details for that framework.

<!-- otel:language-links -->

## Send telemetry to Orvo

Send OTLP over HTTPS directly for a single service or to get a first example running. Use the [OpenTelemetry Collector](/docs/opentelemetry/collector) when applications export gRPC, when several services share a gateway, or when you want to centralize queueing, filtering, retries, or sampling. The Collector sends OTLP over HTTP to Orvo and can hold the ingestion key for the applications behind it.

<!-- otel:otlp-env -->

| Ingest setting | Value |
| --- | --- |
| Signal paths | `POST /v1/traces`, `POST /v1/metrics`, `POST /v1/logs` |
| Protocol | OTLP HTTP with protobuf or JSON |
| Authentication | `Authorization: Bearer YOUR_INGESTION_KEY` |
| Body limit | 10 MiB on the wire and after decompression |
| Success | `200 OK` with an OTLP export response. Allow time for the ingest queue to deliver records. |
| Metric types | Sum, Gauge, and explicit-bucket Histogram |

Set a stable `service.name` per logical service and add `deployment.environment.name` and `service.version` through `OTEL_RESOURCE_ATTRIBUTES`. Use the same resource attributes for all three signals. For request charts and the service map, record server spans with a templated `http.route`. Instrument outbound calls so they propagate W3C trace context across services.

## See what arrived

Check **Home** for the ingestion onboarding state. Then filter by service and recent time in Traces, Logs, or Metrics. In the Cartlane demo below, the checkout trace separates payment processing from the database connection wait. The same view works for any framework that emits the corresponding spans.

<figure>
  <img src="/docs/screenshots/product/traces-checkout.webp" alt="Cartlane checkout trace in Orvo with a PostgreSQL connection wait selected in the waterfall" width="2810" height="1600" loading="lazy" />
  <figcaption>Orvo's trace waterfall with synthetic Cartlane demo telemetry.</figcaption>
</figure>

[Verify your setup](/docs/getting-started/verify-your-setup) walks through service attributes, correlated logs, and missing signals. See the [HTTP ingest reference](/docs/reference/api) for request formats and error codes.
