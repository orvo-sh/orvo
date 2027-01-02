---
title: Actix Web
seoTitle: OpenTelemetry for Actix Web middleware
description: Trace Actix Web routes and incoming W3C context with tracing-actix-web and the Rust OTLP exporter.
updated: 2027-01-01
order: 2
---

# OpenTelemetry for Actix Web

Use `TracingLogger` to create request spans. The middleware's OpenTelemetry version feature enables incoming trace-context extraction. Register the tracing subscriber once, outside the `HttpServer` worker factory.

## Install and configure

Use Rust 1.91 or newer. In a new directory, start with `cargo new actix-demo` and `cd actix-demo`.

<!-- otel:rust-server-deps -->

Add these entries under the same dependencies section.

```toml
actix-web = "4"
tracing-actix-web = { version = "0.7.26", features = ["opentelemetry_0_33"] }
```

<!-- otel:otlp-env -->

## Wrap the application

<!-- otel:rust-server-sdk -->

Replace `src/main.rs`.

```rust
mod telemetry;

use actix_web::{App, HttpServer, get, web};
use tracing_actix_web::TracingLogger;

#[get("/stock/{sku}")]
#[tracing::instrument(skip(sku))]
async fn stock(sku: web::Path<String>) -> String {
    format!("{} is available", sku.into_inner())
}

#[actix_web::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let provider = telemetry::start()?;
    let result = HttpServer::new(|| App::new().wrap(TracingLogger::default()).service(stock))
        .bind(("127.0.0.1", 8080))?
        .run()
        .await;
    provider.shutdown()?;
    result?;
    Ok(())
}
```

Run `cargo run`, then in a separate terminal run `curl -fsS http://127.0.0.1:8080/stock/demo`.

<!-- otel:verify-traces -->

Open the request span and verify that it contains the `stock` child. For a slow endpoint, put a child span around the exact blocking or database operation to see its contribution. Actix creates application instances per worker, while the OpenTelemetry providers and subscriber in this example are shared per process.

## Deploy and troubleshoot

- Actix executes middleware in reverse registration order. Place `TracingLogger` outside authentication and error middleware if you need spans for requests that terminate there.
- Select the OpenTelemetry feature that matches the SDK and tracing layer. If upstream traces split, verify that the feature is enabled and that gateways preserve W3C trace headers.
- Instrument outgoing clients separately. For `web::block` or other off-thread work, carry the parent context to the work and create a child span there.
- This example exports traces. Attach the [Rust logging bridge and metric provider](/docs/opentelemetry/rust) when you need application events or instruments as well. Give workers time to finish before the tracing provider shuts down.

See the [tracing-actix-web reference](https://docs.rs/tracing-actix-web/latest/tracing_actix_web/).
