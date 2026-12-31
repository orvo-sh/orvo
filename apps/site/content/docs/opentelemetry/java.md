---
title: Java
seoTitle: OpenTelemetry Java setup guide
description: Configure the OpenTelemetry Java agent to export traces, metrics, and correlated logs to Orvo over OTLP HTTP.
updated: 2026-12-31
order: 5
previous: opentelemetry/python
next: opentelemetry/dotnet
---

# Java

The fastest way to instrument JVM services (Spring Boot, Micronaut, Quarkus, Ktor) for Orvo is the zero-code **OpenTelemetry Java agent**, which exports traces, metrics, and bridged SLF4J/Logback/Log4j2 logs over OTLP HTTP.

## Download the Java agent

```bash
curl -fsSL -o opentelemetry-javaagent.jar \
  https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/latest/download/opentelemetry-javaagent.jar
```

## Configure environment variables

Set `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` explicitly alongside your Orvo ingest endpoint and key:

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
OTEL_LOGS_EXPORTER=otlp
```

## Run your application

Attach `-javaagent` before `-jar`:

```bash
java -javaagent:./opentelemetry-javaagent.jar -jar build/libs/app.jar
```

In containers, add `-javaagent:/app/opentelemetry-javaagent.jar` to `JAVA_TOOL_OPTIONS` or your container `ENTRYPOINT`.

## Logs and metrics notes

- **Automatic log correlation:** With `OTEL_LOGS_EXPORTER=otlp`, the Java agent bridges Logback, Log4j2, and `java.util.logging` automatically and attaches the active `TraceId` and `SpanId` so records link to traces in [Logs](/docs/product/logs).
- **Histogram aggregation:** Keep the default explicit-bucket histogram setting (`OTEL_EXPORTER_OTLP_METRICS_DEFAULT_HISTOGRAM_AGGREGATION=explicit_bucket_histogram`). Do **not** switch to `base2_exponential_bucket_histogram`, as Orvo ignores `ExponentialHistogram` metrics.

## Troubleshooting

- **Exporter attempts gRPC or port `4317`.** Verify `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` is exported in the JVM process environment.
- **Unmatched HTTP routes (`/*`).** Check that your framework instrumentation is active so the `Server` span records templated `http.route` attributes.
- **Missing logs.** Confirm `OTEL_LOGS_EXPORTER=otlp` is set and your app logs via SLF4J, Logback, Log4j2, or JUL rather than raw `System.out.println`.

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Confirm JVM spans, logs, and `$request.*` metrics in Orvo.
- [Traces](/docs/product/traces): Inspect Spring/HTTP server spans and database dependencies.
- [Alerts](/docs/product/alerts): Alert on `$request.error_rate` and `$request.duration`.
