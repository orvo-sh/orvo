---
title: Axum
seoTitle: OpenTelemetry for Axum and Tower
description: Add Axum OpenTelemetry middleware, propagate W3C request context, and inspect async handler spans in Orvo.
updated: 2027-01-01
order: 1
---

# OpenTelemetry for Axum

Use an Axum-aware Tower layer to extract inbound context and record spans with matched route information. Use `tracing::Instrument` to track async work inside a request without holding a span guard across a task yield.

## Install and configure

Use Rust 1.91 or newer. To start from an empty directory, run `cargo new axum-demo` and `cd axum-demo`.

<!-- otel:rust-server-deps -->

Add the Axum server and its instrumentation to the same dependencies section.

```toml
axum = "0.8"
axum-tracing-opentelemetry = "0.42"
tokio = { version = "1", features = ["macros", "rt-multi-thread", "net", "signal", "time"] }
```

<!-- otel:otlp-env -->

## Start the SDK and add a Tower layer

<!-- otel:rust-server-sdk -->

Replace `src/main.rs`.

```rust
mod telemetry;

use axum::{Router, extract::Path, routing::get};
use axum_tracing_opentelemetry::middleware::OtelAxumLayer;
use std::time::Duration;
use tracing::Instrument as _;

async fn stock(Path(sku): Path<String>) -> String {
    async move {
        tokio::time::sleep(Duration::from_millis(100)).await;
        format!("{sku} is available")
    }
    .instrument(tracing::info_span!("stock.lookup"))
    .await
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let provider = telemetry::start()?;
    let app = Router::new()
        .route("/stock/{sku}", get(stock))
        .layer(OtelAxumLayer::default());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:8080").await?;
    let result = axum::serve(listener, app).with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
    }).await;
    provider.shutdown()?;
    result?;
    Ok(())
}
```

Run `cargo run` and send `curl -fsS http://127.0.0.1:8080/stock/demo`. For a production container, include its termination signal in the graceful shutdown future.

<!-- otel:verify-traces -->

Look for `/stock/{sku}` and its `stock.lookup` span. In a real service, a 100 ms lookup inside a 500 ms request points to time elsewhere in the route or middleware. If using an upstream instrumented client, send `traceparent` and verify the server span joins the caller's trace.

## Deploy and troubleshoot

- Apply the layer after adding the routes you want to instrument, including merged routers. Check that requests rejected by auth or other middleware pass through the tracing layer if you need those errors in your traces.
- `tower_http::trace::TraceLayer` is useful for local tracing events. Configure layers deliberately if adding it alongside OpenTelemetry middleware so you can distinguish the request spans they create.
- The example exports trace spans. For correlated application logs and custom metrics, add appropriate providers to the subscriber and application as described in [OpenTelemetry for Rust](/docs/opentelemetry/rust).

See the [Axum instrumentation reference](https://docs.rs/axum-tracing-opentelemetry/latest/axum_tracing_opentelemetry/).
