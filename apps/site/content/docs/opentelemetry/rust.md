---
title: Rust
seoTitle: OpenTelemetry for Rust applications and CLIs
description: Use the Rust OpenTelemetry SDK to export spans, counters, and structured tracing events over OTLP HTTP.
updated: 2027-01-01
order: 7
---

# OpenTelemetry for Rust

Use the Rust OpenTelemetry SDK for spans and metrics, and a `tracing` subscriber layer to bridge structured events to OpenTelemetry logs. This standalone example sends all three signals from a short-lived program.

<!-- otel:framework-links -->

## Install and configure

Use Rust 1.91 or newer. Run `cargo new orvo-worker` and `cd orvo-worker` if you need a project. Add these entries under `[dependencies]` in `Cargo.toml`.

```toml
opentelemetry = "0.33"
opentelemetry_sdk = "0.33"
opentelemetry-otlp = { version = "0.33", features = ["reqwest-rustls"] }
opentelemetry-appender-tracing = "0.33"
tracing = "0.1"
tracing-subscriber = "0.3"
```

<!-- otel:otlp-env -->

## Run a standalone job

Replace `src/main.rs`. The HTTP exporters use the crate's default blocking HTTP transport with TLS enabled. This example holds an OpenTelemetry context during synchronous work, so the log bridge can pick up the trace and span IDs.

```rust
use opentelemetry::{trace::{TraceContextExt, Tracer, TracerProvider}, Context};
use opentelemetry_appender_tracing::layer::OpenTelemetryTracingBridge;
use opentelemetry_otlp::{LogExporter, MetricExporter, SpanExporter};
use opentelemetry_sdk::{
    logs::SdkLoggerProvider, metrics::SdkMeterProvider, trace::SdkTracerProvider, Resource,
};
use tracing_subscriber::prelude::*;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let resource = Resource::builder().build();
    let traces = SdkTracerProvider::builder()
        .with_resource(resource.clone())
        .with_batch_exporter(SpanExporter::builder().with_http().build()?)
        .build();
    let metrics = SdkMeterProvider::builder()
        .with_resource(resource.clone())
        .with_periodic_exporter(MetricExporter::builder().with_http().build()?)
        .build();
    let logs = SdkLoggerProvider::builder()
        .with_resource(resource)
        .with_batch_exporter(LogExporter::builder().with_http().build()?)
        .build();

    tracing_subscriber::registry()
        .with(OpenTelemetryTracingBridge::new(&logs))
        .init();

    let completed = opentelemetry::metrics::MeterProvider::meter(&metrics, "billing")
        .u64_counter("billing.jobs.completed")
        .build();
    {
        let span = traces.tracer("billing").start("billing.reconcile");
        let context = Context::current_with_span(span);
        let _guard = context.attach();
        completed.add(1, &[]);
        tracing::info!("Reconciliation completed");
    }

    traces.shutdown()?;
    metrics.shutdown()?;
    logs.shutdown()?;
    Ok(())
}
```

Run `cargo run`.

<!-- otel:verify-traces -->

Check **Metrics** for `billing.jobs.completed` and **Logs** for the reconciliation message. Open its **Trace** link to inspect `billing.reconcile`.

## Instrument an existing program

- If your application already creates spans through `tracing`, add a compatible `tracing-opentelemetry` layer alongside the log bridge. The log bridge alone exports events. For correlation with an async tracing span, configure compatible context bridging instead of holding an attached OpenTelemetry context guard across an `.await`.
- Add W3C context propagation at inbound and outbound boundaries. For async application spans, use instrumentation that enters the span when a future is polled.
- Initialize each provider once. Shut providers down after draining work, and do so before stopping any runtime an exporter relies on.
- For `401` responses, check the bearer header. For failed TLS connections, check your transport feature and the CA roots in the runtime environment.

See the [Rust OTLP exporter reference](https://docs.rs/opentelemetry-otlp/latest/opentelemetry_otlp/) and [Collector setup](/docs/opentelemetry/collector).
