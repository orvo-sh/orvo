---
title: Fastify
seoTitle: OpenTelemetry for Fastify hooks and routes
description: Use the Fastify OpenTelemetry plugin and Node SDK to trace route hooks, validation, and handler work in Orvo.
updated: 2027-01-01
order: 2
---

# OpenTelemetry for Fastify

Use Fastify's maintained `@fastify/otel` plugin together with Node HTTP instrumentation. The plugin traces Fastify handlers and lifecycle hooks. The HTTP instrumentation connects the request to upstream services.

## Install and configure

Use Node.js 22.15 or later, Fastify 5, and the current SDK versions supported by the [Fastify instrumentation package](https://github.com/fastify/otel#install).

```sh
npm install fastify@5 @fastify/otel @opentelemetry/sdk-node @opentelemetry/instrumentation-http
```

<!-- otel:otlp-env -->

## Bootstrap tracing before starting Fastify

Create `instrumentation.cjs`.

```javascript
const { NodeSDK } = require('@opentelemetry/sdk-node');
const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http');
const { FastifyOtelInstrumentation } = require('@fastify/otel');

const sdk = new NodeSDK({ instrumentations: [new HttpInstrumentation()] });
sdk.start();

module.exports = { sdk, fastifyOtel: new FastifyOtelInstrumentation() };
```

Create `server.cjs`. Await plugin registration before defining the routes it should instrument.

```javascript
const { sdk, fastifyOtel } = require('./instrumentation.cjs');
const Fastify = require('fastify');
const { setTimeout: delay } = require('node:timers/promises');

async function main() {
  const app = Fastify({ logger: true });
  await app.register(fastifyOtel.plugin());

  app.addHook('preHandler', async () => {
    await delay(100);
  });

  app.get('/catalog/:id', async (request) => {
    return { id: request.params.id };
  });

  const shutdown = async () => {
    try {
      await app.close();
    } finally {
      await sdk.shutdown();
    }
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  await app.listen({ host: '127.0.0.1', port: 3000 });
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await sdk.shutdown();
});
```

Run `node server.cjs`, then in another terminal run `curl -fsS http://127.0.0.1:3000/catalog/42`.

## Distinguish hook time from handler time

<!-- otel:verify-traces -->

Look for the Fastify hook and handler spans. This example spends about 100 ms in `preHandler`; that distinction matters when a real hook performs authorization or fetches shared request data. For a plugin registered in a child context, Fastify encapsulation limits the routes and hooks it can see. Register at the scope whose routes you want to instrument.

## Deploy and troubleshoot

- If only the HTTP span appears, check that the plugin was registered before the routes and at the right scope. Follow the plugin's route options to skip high-volume health checks or individual hook spans.
- Use a single Fastify instrumentor. If an existing auto-instrumentation bundle enables a separate Fastify instrumentor, disable it before adding this plugin.
- Fastify's `logger: true` writes Pino logs to stdout. Add Pino instrumentation and an OTLP log pipeline, or collect structured stdout with the [Collector](/docs/opentelemetry/collector). Explicitly record application metrics for domain events, such as catalog misses.

See the [Node.js guide](/docs/opentelemetry/nodejs) for the underlying SDK.
