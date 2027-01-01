---
title: Express
seoTitle: OpenTelemetry for Express on Node.js
description: Trace Express route handlers and outbound HTTP calls, and correlate Pino logs with request traces in Orvo.
updated: 2027-01-01
order: 1
---

# OpenTelemetry for Express

Start Node's HTTP and Express instrumentations before Express loads. The HTTP instrumentation creates the server span and propagates context. Express instrumentation supplies route information and records work inside the routing stack.

## Install and configure

Use Node.js 22 or later and Express 5. In a new project, run `npm init -y` before installing dependencies.

```sh
npm install express@5 pino @opentelemetry/api @opentelemetry/auto-instrumentations-node
```

<!-- otel:otlp-env -->

## Run the app with instrumentation preloaded

Save this as `server.cjs`.

```javascript
const express = require('express');
const pino = require('pino');
const { trace } = require('@opentelemetry/api');
const { setTimeout: delay } = require('node:timers/promises');

const app = express();
const logger = pino();
const tracer = trace.getTracer('orders');

app.get('/orders/:id', async (req, res) => {
  await tracer.startActiveSpan('orders.lookup', async (span) => {
    try {
      await delay(150);
      logger.info('Order lookup completed');
      res.json({ id: req.params.id });
    } finally {
      span.end();
    }
  });
});

app.listen(3000);
```

```sh
export OTEL_NODE_ENABLED_INSTRUMENTATIONS=http,express,pino
export OTEL_LOGS_EXPORTER=otlp
node --require @opentelemetry/auto-instrumentations-node/register server.cjs
```

Send `curl -fsS http://127.0.0.1:3000/orders/42`. The CommonJS example uses a preload so the instrumentors can hook the first `require()`. For applications that load ESM dependencies through `import`, follow the [ESM loader instructions](https://github.com/open-telemetry/opentelemetry-js/tree/main/experimental/packages/opentelemetry-instrumentation#instrumentation-for-ecmascript-modules-esm-in-nodejs).

## Verify the request and log

<!-- otel:verify-traces -->

Open the trace for `/orders/:id`. The `orders.lookup` span should account for about 150 ms. In **Logs**, open the Pino message and follow the **Trace** link. When diagnosing middleware latency, use custom spans for asynchronous work that should cover the entire awaited operation. To trace Node's built-in `fetch` on outbound requests, also enable the `undici` instrumentor.

## Deploy and troubleshoot

- If you only see a generic HTTP span, verify that Express was first loaded after instrumentation started. Bundle or loader changes can alter that ordering.
- Keep tracing active through the error middleware. Record handled exceptions where appropriate and avoid attaching full requests or response bodies.
- In a long-lived server, stop accepting traffic and drain in-flight requests before stopping the telemetry SDK. See the [Node.js guide](/docs/opentelemetry/nodejs) for programmatic lifecycle control and custom metrics.
