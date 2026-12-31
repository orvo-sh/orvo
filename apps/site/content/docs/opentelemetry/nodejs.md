---
title: Node.js
seoTitle: OpenTelemetry Node.js setup guide
description: Instrument Node.js services with OpenTelemetry HTTP/protobuf exporters, logger bridges, and clean HTTP spans.
updated: 2026-12-31
order: 2
previous: opentelemetry/overview
next: opentelemetry/go
---

# Node.js

Instrument Node.js services using `@opentelemetry/sdk-node`, `@opentelemetry/auto-instrumentations-node`, and the OTLP HTTP/protobuf exporters.

## Install packages

```bash
npm install \
  @opentelemetry/sdk-node \
  @opentelemetry/auto-instrumentations-node \
  @opentelemetry/exporter-trace-otlp-proto \
  @opentelemetry/exporter-metrics-otlp-proto \
  @opentelemetry/exporter-logs-otlp-proto \
  @opentelemetry/sdk-metrics \
  @opentelemetry/sdk-logs
```

## Configure environment variables

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
```

Orvo reads `deployment.environment.name` first and falls back to `deployment.environment`, so both work cleanly.

## Initialize the SDK

Create `instrumentation.mjs` and load it before any framework or database imports:

```javascript
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-proto';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';

const sdk = new NodeSDK({
  traceExporter: new OTLPTraceExporter(),
  metricReaders: [
    new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter(),
    }),
  ],
  logRecordProcessors: [
    new BatchLogRecordProcessor(new OTLPLogExporter()),
  ],
  instrumentations: [getNodeAutoInstrumentations()],
});

sdk.start();

const shutdown = async () => {
  await sdk.shutdown();
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
```

Start your application with `--import` (Node.js 20.6+) so auto-instrumentation patches modules before your server loads:

```bash
node --import ./instrumentation.mjs server.mjs
```

## Logs and trace correlation

`@opentelemetry/auto-instrumentations-node` does **not** capture `console.log`—it bridges structured loggers such as **Pino** (`pino`) or **Winston** (`winston`) automatically when they are imported after `sdk.start()`. Using Pino inside an HTTP handler emits structured OTLP logs carrying the active span's `TraceId` and `SpanId` so Orvo displays the **Trace** link in [Logs](/docs/product/logs):

```javascript
import pino from 'pino';

const logger = pino();

app.post('/v1/checkout', (req, res) => {
  logger.info({ orderId: req.body.orderId }, 'starting checkout');
  res.json({ ok: true });
});
```

## HTTP span and metric conventions

- **One `Server` span per request:** Auto-instrumentation creates one `Kind: Server` span per incoming HTTP request with `http.request.method`, templated `http.route`, and numeric `http.response.status_code`—which powers [Service map](/docs/product/service-map), [API monitoring dashboards](/docs/product/dashboards), and `$request.*` [Metrics](/docs/product/metrics).
- **Status handling:** Let HTTP instrumentations mark 5xx failures as `Error` while leaving normal 4xx responses unset.
- **Metrics:** Avoid configuring `ExponentialHistogram` aggregation views; Orvo ingests `Sum`, `Gauge`, and explicit-bucket `Histogram` instruments.

## Troubleshooting

- **Missing framework spans or logger correlation.** Confirm `--import ./instrumentation.mjs` runs before your application entrypoint (`server.mjs` or framework boot).
- **Short-lived scripts or cron jobs drop spans.** Call `await sdk.shutdown()` before exiting so batch processors flush pending data.
- **Port `4317` connection errors.** You installed or configured a gRPC exporter (`-grpc`); switch to the `-otlp-proto` packages and `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf`.

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Check spans, logs, and `$request.*` metrics in Orvo.
- [Logs](/docs/product/logs): Filter JSON-parsed log bodies and jump to linked traces.
- [Traces](/docs/product/traces): Inspect Node.js runtime, framework, and database waterfall icons.
