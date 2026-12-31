---
title: Send your first telemetry
seoTitle: Send OpenTelemetry data over OTLP HTTP
description: Send OTLP HTTP traces, logs, and metrics to Orvo from curl or a Node.js quickstart.
updated: 2026-12-31
order: 2
previous: getting-started/introduction
next: getting-started/verify-your-setup
---

# Send your first telemetry

Orvo accepts standard OpenTelemetry signals over **OTLP HTTP**. You do not need a proprietary SDK—configure any OpenTelemetry SDK or Collector with your app's ingestion key and point it at `https://ingest.orvo.sh`.

## Prerequisites

- An Orvo organization and app.
- Your app's ingestion key from **Overview → Start sending telemetry → Copy ingestion key** or **Settings → Ingestion keys** (new apps start with a provisioned **Default key**).
- Prefer an AI coding assistant to wire up your repository? Use **Set up with agent** in the Overview onboarding card, which provides Orvo's setup instructions at `https://orvo.sh/SKILL.md`.

## Ingest contract at a glance

| Setting | Value |
| --- | --- |
| Endpoints | `POST https://ingest.orvo.sh/v1/traces`, `/v1/logs`, `/v1/metrics` |
| Protocol | **OTLP HTTP only** (`http/protobuf` or `http/json`). Direct gRPC is not supported—use the [OpenTelemetry Collector](/docs/opentelemetry/collector) to bridge gRPC-only apps. |
| Authentication | `Authorization: Bearer YOUR_INGESTION_KEY` |
| Content types | `application/x-protobuf` (default if omitted) or `application/json`; optional `Content-Encoding: gzip` (up to 4 layers) |
| Max payload size | `10 MiB` (enforced on both raw request body and each decompressed layer) |
| Success response | `202 Accepted` (records are flushed to storage in ~`5` seconds) |

## Quick connectivity check with curl

Confirm your ingestion key and network path in seconds before configuring an SDK:

```bash
curl -i -X POST "https://ingest.orvo.sh/v1/logs" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "resourceLogs": [{
      "resource": {
        "attributes": [
          { "key": "service.name", "value": { "stringValue": "checkout-api" } },
          { "key": "deployment.environment.name", "value": { "stringValue": "production" } }
        ]
      },
      "scopeLogs": [{
        "logRecords": [{
          "timeUnixNano": "'"$(date +%s)000000000"'",
          "severityNumber": 9,
          "severityText": "INFO",
          "body": { "stringValue": "Hello from Orvo curl smoke test" }
        }]
      }]
    }]
  }'
```

Expect `HTTP/2 202`. Within a few seconds, the record appears under **Telemetry → Logs**.

## Standard environment variables

Most OpenTelemetry SDKs honor these variables directly:

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=1.0.0"
```

## Working Node.js quickstart

Install the OpenTelemetry Node.js SDK, HTTP/protobuf exporters, and auto-instrumentations:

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

Create `instrumentation.mjs` to initialize traces, metrics, and logs before your app starts:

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

Load `instrumentation.mjs` before your server entrypoint so HTTP and framework modules are patched before import:

```bash
node --import ./instrumentation.mjs server.mjs
```

:::info
Plain `console.log` calls are not exported as OTLP logs. Use a supported structured logger such as Pino or Winston (bridged by `@opentelemetry/auto-instrumentations-node`) so logs export with active `trace_id` and `span_id` correlation. Incoming HTTP requests automatically generate `$request.count`, `$request.error_rate`, and `$request.duration` metrics in **Metrics** from your exported `Server` spans.
:::

## Other languages and collectors

- [Node.js](/docs/opentelemetry/nodejs)
- [Go](/docs/opentelemetry/go)
- [Python](/docs/opentelemetry/python)
- [Java](/docs/opentelemetry/java)
- [.NET](/docs/opentelemetry/dotnet)
- [Rust](/docs/opentelemetry/rust)
- [OpenTelemetry Collector](/docs/opentelemetry/collector)

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Check that traces, logs, metrics, and resource metadata look right in Orvo.
- [Your first investigation](/docs/getting-started/your-first-investigation): Practice debugging with Logs, Traces, Metrics, and Scout.
- [OpenTelemetry overview](/docs/opentelemetry/overview): Review HTTP span conventions and supported metric types.
