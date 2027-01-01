Put these dependencies under `[dependencies]` in `Cargo.toml`. The tracing layer and the OpenTelemetry SDK need compatible API versions.

```toml
opentelemetry = "0.33"
opentelemetry_sdk = "0.33"
opentelemetry-otlp = { version = "0.33", features = ["reqwest-rustls"] }
tracing = "0.1"
tracing-opentelemetry = "0.34"
tracing-subscriber = "0.3"
```
