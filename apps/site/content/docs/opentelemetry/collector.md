---
title: Collector
seoTitle: OpenTelemetry Collector setup guide
description: Bridge gRPC and HTTP telemetry through the OpenTelemetry Collector to Orvo's OTLP HTTP ingest.
updated: 2026-12-31
order: 8
previous: opentelemetry/rust
next: guides/investigate-a-production-incident
---

# OpenTelemetry Collector

Use the OpenTelemetry Collector when you want centralized batching, tail/head filtering, or resource enrichment—or when applications only speak **OTLP gRPC (`4317`)** and need a local bridge into Orvo's **OTLP HTTP** ingest (`otlphttp/orvo`).

## Collector configuration

Point your apps at the local Collector (`localhost:4317` for gRPC or `localhost:4318` for HTTP) and export to Orvo with `otlphttp/orvo`:

```yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318

processors:
  memory_limiter:
    check_interval: 5s
    limit_mib: 512
    spike_limit_mib: 128
  batch:
    send_batch_size: 1024
    send_batch_max_size: 2048
    timeout: 5s

exporters:
  otlphttp/orvo:
    endpoint: https://ingest.orvo.sh
    compression: gzip
    headers:
      Authorization: "Bearer ${env:ORVO_INGESTION_KEY}"

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, batch]
      exporters: [otlphttp/orvo]
    logs:
      receivers: [otlp]
      processors: [memory_limiter, batch]
      exporters: [otlphttp/orvo]
    metrics:
      receivers: [otlp]
      processors: [memory_limiter, batch]
      exporters: [otlphttp/orvo]
```

## Notes on receivers, batches, and host metrics

- **Payload limits (`10 MiB`):** Keep `batch.send_batch_max_size` reasonable so neither the compressed gzip body nor the decompressed protobuf payload exceeds `10 MiB` (`413 payload_too_large`).
- **Supported metric types:** Orvo ingests `Sum`, `Gauge`, and explicit-bucket `Histogram` metrics. `ExponentialHistogram` and `Summary` metrics are ignored at ingest.
- **Collector `hostmetrics` vs. Orvo Hosts:** If you add a `hostmetrics` receiver to the Collector, its `system.*` series appear in **Telemetry → Metrics** (and can be plotted in **Custom dashboards**). The **Monitoring → Hosts** inventory specifically tracks Linux servers enrolled with [Orvo Agent](/docs/product/hosts).
- **Resource enrichment:** When sharing one Collector across multiple services or environments, preserve each upstream service's `service.name`, `deployment.environment.name`, and `service.version` rather than overwriting them globally.

## Troubleshooting

- **`401` from `otlphttp/orvo`.** Verify `ORVO_INGESTION_KEY` is exported in the Collector environment and the header keeps the `"Bearer ..."` prefix.
- **`413 payload_too_large`.** Lower `send_batch_max_size` in the `batch` processor so each request stays comfortably below `10 MiB` uncompressed.
- **`503 queue_unavailable`.** Enable or keep the Collector's default `sending_queue` and `retry_on_failure` settings so transient backpressure retries automatically.

## Next steps

- [Investigate a production incident](/docs/guides/investigate-a-production-incident): Use Orvo once Collector pipelines are flowing.
- [Verify your setup](/docs/getting-started/verify-your-setup): Confirm traces, logs, and `$request.*` metrics arrive cleanly.
- [Hosts](/docs/product/hosts): Enroll Linux servers with Orvo Agent for the Hosts inventory.
- [API reference](/docs/reference/api): Full `POST /v1/logs`, `/v1/traces`, and `/v1/metrics` specifications.
