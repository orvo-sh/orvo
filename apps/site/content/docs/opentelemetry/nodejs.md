---
title: Node.js
description: Send OpenTelemetry data from a Node.js application to Orvo.
order: 2
previous: opentelemetry/overview
next: opentelemetry/go
---
# Node.js

Node.js is one of the fastest ways to get full Orvo value because the OpenTelemetry ecosystem already covers common HTTP, database, and framework paths well.

## Install dependencies

```bash
npm install @opentelemetry/sdk-node @opentelemetry/auto-instrumentations-node @opentelemetry/sdk-metrics @opentelemetry/sdk-logs @opentelemetry/exporter-trace-otlp-proto @opentelemetry/exporter-metrics-otlp-proto @opentelemetry/exporter-logs-otlp-proto
```

## Configure OpenTelemetry

Reuse an existing SDK or Collector when present. The following example is for a new Node.js setup; do not initialize a second SDK alongside existing instrumentation.

Set the service and environment to this deployment's actual identity. Supply the authorization header through runtime secrets; the value below is a placeholder.

```bash
export OTEL_SERVICE_NAME=checkout-api
export OTEL_RESOURCE_ATTRIBUTES=deployment.environment=production
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
```

`deployment.environment.name` is the current OpenTelemetry attribute. This example uses the legacy `deployment.environment` for compatibility with Orvo deployments that read that attribute. Preserve existing environment metadata and verify ingestion support before migrating.

## Send data to Orvo

Create an `instrumentation.mjs` file:

```js
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-proto';

const sdk = new NodeSDK({
  traceExporter: new OTLPTraceExporter(),
  metricReaders: [
    new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() })
  ],
  logRecordProcessors: [
    new BatchLogRecordProcessor(new OTLPLogExporter())
  ],
  instrumentations: [getNodeAutoInstrumentations()]
});

sdk.start();

process.once('SIGTERM', () => {
  sdk.shutdown().catch(() => {
    process.exitCode = 1;
  });
});
```

Load this before application modules using your framework's instrumentation entrypoint or Node's `--import ./instrumentation.mjs` startup option. ESM applications may also need the OpenTelemetry instrumentation loader hook; follow the [official Node.js instructions](https://opentelemetry.io/docs/languages/js/getting-started/nodejs/) for the installed versions and module system.

These exporters use the standard environment variables above. The metric reader exports metrics that instruments actually record; it does not create host metrics. The log processor exports OpenTelemetry log records; connect your existing logger through its supported bridge or auto-instrumentation to produce them. Plain `console.log` calls are not automatically OpenTelemetry logs.

## Verify telemetry

Trigger a real development request and inspect the exported span in Orvo:

- One HTTP `SERVER` span per handled incoming request, with method, duration, response status, and the intended service/environment.
- A templated `http.route` on that server span when the router provides it. Internal framework spans with route attributes do not supply the server span's endpoint breakdown. Use supported framework hooks to enrich the existing server span; do not create another request span.
- Server 5xx responses classified as errors. Ordinary server 4xx responses are not automatically span errors.
- Logs from the connected logger and metrics from configured instruments, if those signals are enabled. Verify each signal independently.

Use `http.request.method` and `http.response.status_code` for current HTTP conventions; Orvo also supports legacy `http.method` and `http.status_code`. Preserve the integration's conventions unless intentionally migrating. Never replace an unavailable route template with a raw path. Trace-based counts reflect retained spans when sampling is enabled.

## Common issues

- Exporters start too late in the boot sequence.
- The service name defaults to something vague.
- You send traces but forget logs or metrics.
- Your header uses the wrong auth format.

## Related pages

- [OpenTelemetry overview](/docs/opentelemetry/overview)
- [Logs](/docs/product/logs)
- [Traces](/docs/product/traces)
