---
title: Rust
seoTitle: OpenTelemetry Rust setup guide
description: Export Rust traces, metrics, and tracing logs to Orvo over OTLP HTTP/protobuf.
updated: 2026-12-31
order: 7
previous: opentelemetry/dotnet
next: opentelemetry/collector
---

# Rust

Instrument Rust applications using `opentelemetry-otlp` with the `http-proto` and `reqwest-client` features alongside `opentelemetry-appender-tracing`.

## Add dependencies (`Cargo.toml`)

Enable `http-proto` and `reqwest-client` explicitly on `opentelemetry-otlp` so the exporter sends OTLP HTTP/protobuf rather than gRPC:

```toml
[dependencies]
opentelemetry = "0.29"
opentelemetry_sdk = { version = "0.29", features = ["rt-tokio"] }
opentelemetry-otlp = { version = "0.29", features = ["http-proto", "reqwest-client", "trace", "metrics", "logs"] }
opentelemetry-appender-tracing = "0.29"
tokio = { version = "1", features = ["macros", "rt-multi-thread"] }
tracing = "0.1"
tracing-subscriber = { version = "0.3", features = ["registry"] }
```

## Configure environment variables

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
```

## Initialize providers and shut down cleanly

Build a shared `Resource` (which reads `OTEL_SERVICE_NAME` and `OTEL_RESOURCE_ATTRIBUTES`), create the HTTP exporters, attach `OpenTelemetryTracingBridge` to `tracing_subscriber`, and flush all three providers on shutdown:

```rust
use opentelemetry::global;
use opentelemetry_appender_tracing::layer::OpenTelemetryTracingBridge;
use opentelemetry_otlp::{LogExporter, MetricExporter, SpanExporter};
use opentelemetry_sdk::{
    logs::SdkLoggerProvider,
    metrics::SdkMeterProvider,
    trace::SdkTracerProvider,
    Resource,
};
use tracing_subscriber::prelude::*;

fn init_telemetry() -> Result<(SdkTracerProvider, SdkMeterProvider, SdkLoggerProvider), Box<dyn std::error::Error>> {
    let resource = Resource::builder().build();

    let span_exporter = SpanExporter::builder().with_http().build()?;
    let tracer_provider = SdkTracerProvider::builder()
        .with_resource(resource.clone())
        .with_batch_exporter(span_exporter)
        .build();
    global::set_tracer_provider(tracer_provider.clone());

    let metric_exporter = MetricExporter::builder().with_http().build()?;
    let meter_provider = SdkMeterProvider::builder()
        .with_resource(resource.clone())
        .with_periodic_exporter(metric_exporter)
        .build();
    global::set_meter_provider(meter_provider.clone());

    let log_exporter = LogExporter::builder().with_http().build()?;
    let logger_provider = SdkLoggerProvider::builder()
        .with_resource(resource)
        .with_batch_exporter(log_exporter)
        .build();

    tracing_subscriber::registry()
        .with(OpenTelemetryTracingBridge::new(&logger_provider))
        .init();

    Ok((tracer_provider, meter_provider, logger_provider))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let (tracer_provider, meter_provider, logger_provider) = init_telemetry()?;

    tracing::info!(service = "checkout-api", "service started");

    // Flush batch exporters before the Tokio runtime shuts down.
    let _ = tracer_provider.shutdown();
    let _ = meter_provider.shutdown();
    let _ = logger_provider.shutdown();
    Ok(())
}
```

To bridge `tracing` spans into OpenTelemetry trace spans as well, add `tracing-opentelemetry` to your subscriber layer and register `global::set_text_map_propagator(TraceContextPropagator::new())`.

## Troubleshooting

- **Missing `with_http()` method.** Confirm `opentelemetry-otlp` enables both `http-proto` and `reqwest-client` (or `reqwest-blocking-client` outside async runtimes).
- **`401 invalid_ingestion_key`.** Check `OTEL_EXPORTER_OTLP_HEADERS` uses `Authorization=Bearer YOUR_INGESTION_KEY` (with a space after `Bearer` and no extra quotes inside the header value).
- **Nothing appears after short runs.** Call `.shutdown()` on each provider before `main` returns and before the Tokio runtime exits.

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Confirm Rust spans, logs, and metrics in Orvo.
- [OpenTelemetry Collector](/docs/opentelemetry/collector): Offload retries and batching to a local Collector.
- [Traces](/docs/product/traces): Inspect spans and runtime icons in Orvo.
