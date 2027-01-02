---
title: Node.js
seoTitle: OpenTelemetry for Node.js scripts and services
description: Configure Node.js OTLP export for custom spans, lifecycle-aware metrics, and logs in servers, scripts, and workers.
updated: 2027-01-01
order: 2
---

# OpenTelemetry for Node.js

Start the OpenTelemetry Node SDK in a script, worker, or custom HTTP server. You can record application spans, metrics, and log records even if your application uses no web framework.

<!-- otel:framework-links -->

## Install and configure

Use Node.js 22 or later with the current SDK generation. For the example, initialize a project with `npm init -y` if needed.

```sh
npm install @opentelemetry/api@^1.10.0 @opentelemetry/sdk-node@^0.303.0
```

<!-- otel:otlp-env -->

## Run a standalone script

Create `job.mjs`. `NodeSDK` uses the OTLP exporters configured in the environment. Start it before creating instruments or importing dependencies you want to patch.

```javascript
import { logs, metrics, SeverityNumber, trace } from '@opentelemetry/api';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { setTimeout as delay } from 'node:timers/promises';

const sdk = new NodeSDK();
sdk.start();

const completed = metrics.getMeter('billing').createCounter('billing.jobs.completed');
const logger = logs.getLogger('billing');

try {
  await trace.getTracer('billing').startActiveSpan('billing.reconcile', async (span) => {
    try {
      await delay(50);
      completed.add(1);
      logger.emit({ severityNumber: SeverityNumber.INFO, body: 'Reconciliation completed' });
    } finally {
      span.end();
    }
  });
} finally {
  await sdk.shutdown();
}
```

```sh
OTEL_TRACES_EXPORTER=otlp OTEL_METRICS_EXPORTER=otlp OTEL_LOGS_EXPORTER=otlp node job.mjs
```

<!-- otel:verify-traces -->

Look for the `billing.reconcile` span, the `billing.jobs.completed` metric, and the reconciliation message in **Logs**. The SDK emits the log with the active span's context.

## Instrument an existing process

- To patch HTTP servers and clients or supported database drivers, install `@opentelemetry/auto-instrumentations-node` and use `node --require @opentelemetry/auto-instrumentations-node/register server.cjs` as the entrypoint. Use `OTEL_NODE_ENABLED_INSTRUMENTATIONS` to limit what loads. Follow the [ESM loading guidance](https://github.com/open-telemetry/opentelemetry-js/tree/main/experimental/packages/opentelemetry-instrumentation#instrumentation-for-ecmascript-modules-esm-in-nodejs) for ESM dependencies.
- With a programmatic setup, create a NodeSDK once and use its `instrumentations` option to register the instrumentation you need. If you use Pino or Winston, enable the relevant log bridge or collect structured stdout. Ordinary `console.log` output requires a collection path of its own.
- For a long-running service, stop accepting traffic and drain work before awaiting `sdk.shutdown()`. For a short-lived script, flush before returning and avoid forcing exit immediately.
- Keep route templates and metric dimensions bounded. Use explicit-bucket histograms when recording latency in Orvo.

See the [Node.js instrumentation documentation](https://opentelemetry.io/docs/languages/js/getting-started/nodejs/) and [Collector setup](/docs/opentelemetry/collector).
