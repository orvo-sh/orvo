---
title: Collector
seoTitle: OpenTelemetry Collector setup guide
description: Bridge gRPC and HTTP telemetry through the OpenTelemetry Collector to Orvo's OTLP HTTP ingest.
updated: 2027-01-01
order: 8
next: guides/investigate-a-production-incident
---

# OpenTelemetry Collector

Use the OpenTelemetry Collector for centralized batching, sampling, and resource enrichment, or when applications export OTLP gRPC and need a bridge to Orvo’s OTLP HTTP ingest.

## Collector configuration

Point your apps at the local Collector (`localhost:4317` for gRPC or `localhost:4318` for HTTP). The configuration below uses loopback receivers for local development. In a container, bind to the appropriate private interface and restrict access to trusted senders.

```yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 127.0.0.1:4317
      http:
        endpoint: 127.0.0.1:4318

processors:
  memory_limiter:
    check_interval: 5s
    limit_mib: 512
    spike_limit_mib: 128

exporters:
  otlp_http/orvo:
    endpoint: https://ingest.orvo.sh
    compression: gzip
    headers:
      Authorization: "Bearer ${env:ORVO_INGESTION_KEY}"
    sending_queue:
      enabled: true
      sizer: bytes
      queue_size: 33554432
      batch:
        enabled: true
        min_size: 131072
        max_size: 8388608
        flush_timeout: 1s

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [otlp_http/orvo]
    logs:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [otlp_http/orvo]
    metrics:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [otlp_http/orvo]
```

Save the configuration as `otel-collector.yaml`, export your app's key as `ORVO_INGESTION_KEY`, and start a current Collector distribution with the OTLP receiver and HTTP exporter, for example `otelcol --config=otel-collector.yaml` with Collector 0.167 or newer. Keep the Orvo key on the Collector and configure application authentication separately if your Collector requires it. In deployed environments, use TLS for OTLP across network boundaries.

## Notes on receivers, batches, and host metrics

- **Payload limits (`10 MiB`):** The exporter queue batches by encoded bytes and targets at most 8 MiB. An individual oversized record still needs to be limited at the source.
- **Supported metric types:** Orvo ingests `Sum`, `Gauge`, and explicit-bucket `Histogram` metrics. `ExponentialHistogram` and `Summary` metrics are ignored at ingest.
- **Collector `hostmetrics` vs. Orvo Hosts:** If you add a `hostmetrics` receiver to the Collector, its `system.*` series appear in **Telemetry → Metrics** (and can be plotted in **Custom dashboards**). The **Monitoring → Hosts** inventory specifically tracks Linux servers enrolled with [Orvo Agent](/docs/product/hosts).
- **Resource enrichment:** When sharing one Collector across multiple services or environments, preserve each upstream service's `service.name`, `deployment.environment.name`, and `service.version` rather than overwriting them globally.

## Troubleshooting

- **`401` from `otlp_http/orvo`.** Verify `ORVO_INGESTION_KEY` is exported in the Collector environment and the header keeps the `"Bearer ..."` prefix.
- **`413 payload_too_large`.** Lower `sending_queue.batch.max_size` and check for individual records or attributes that exceed the limit.
- **`503 queue_unavailable`.** Enable or keep the Collector's default `sending_queue` and `retry_on_failure` settings so transient backpressure retries automatically.

See the [Collector batching migration guide](https://opentelemetry.io/blog/2026/collector-batching-migration/) for settings on older deployments.

## Next steps

- [Investigate a production incident](/docs/guides/investigate-a-production-incident): Use Orvo once Collector pipelines are flowing.
- [Verify your setup](/docs/getting-started/verify-your-setup): Confirm traces, logs, and `$request.*` metrics arrive cleanly.
- [Hosts](/docs/product/hosts): Enroll Linux servers with Orvo Agent for the Hosts inventory.
- [API reference](/docs/reference/api): Full `POST /v1/logs`, `/v1/traces`, and `/v1/metrics` specifications.
