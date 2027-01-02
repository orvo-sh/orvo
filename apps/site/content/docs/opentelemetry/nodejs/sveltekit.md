---
title: SvelteKit
seoTitle: OpenTelemetry for SvelteKit server requests
description: Enable SvelteKit server spans, initialize the Node SDK before application imports, and export endpoint and load timings to Orvo.
updated: 2027-01-01
order: 5
---

# OpenTelemetry for SvelteKit

SvelteKit can record server hooks, server load functions, form actions, endpoints, and remote functions. This setup uses the Node adapter to register an SDK before the application loads and sends native server spans to Orvo.

## Install and configure

The runnable configuration below uses SvelteKit 2 and version 5 of the Node adapter. Use Node.js 22 or later. Keep your existing integrations in the config.

```sh
npm install @opentelemetry/api @opentelemetry/sdk-node
npm install -D @sveltejs/adapter-node@5
```

<!-- otel:otlp-env -->

Merge these settings into `svelte.config.js`.

```javascript
import adapter from '@sveltejs/adapter-node';

export default {
  kit: {
    adapter: adapter(),
    experimental: {
      instrumentation: { server: true },
      tracing: { server: true }
    }
  }
};
```

For SvelteKit 3, configure the adapter and `tracing: { server: true }` in the SvelteKit Vite plugin. Server instrumentation files are discovered automatically. See the [SvelteKit observability configuration](https://svelte.dev/docs/kit/observability).

## Start the SDK and trace one endpoint

Create `src/instrumentation.server.ts`.

```typescript
import { NodeSDK } from '@opentelemetry/sdk-node';

const sdk = new NodeSDK();
sdk.start();

process.once('sveltekit:shutdown', () => {
  void sdk.shutdown().catch((error) => console.error('Telemetry shutdown failed', error));
});
```

Create `src/routes/api/shipping/+server.ts`.

```typescript
import { json } from '@sveltejs/kit';
import { trace } from '@opentelemetry/api';

export async function GET() {
  return trace.getTracer('shipping').startActiveSpan('shipping.estimate', async (span) => {
    try {
      await new Promise((resolve) => setTimeout(resolve, 150));
      return json({ days: 3 });
    } finally {
      span.end();
    }
  });
}
```

Run `npm run build`, then `HOST=127.0.0.1 PORT=3000 node build`. Send `curl -fsS http://127.0.0.1:3000/api/shipping` from another terminal.

<!-- otel:verify-traces -->

Open the endpoint span and compare it with `shipping.estimate`. For a slow page, use the same approach on a server `load` span to identify whether the delay is inside a dependency call or elsewhere in the request.

## Runtime and deployment details

- Run SDK initialization once in `instrumentation.server.ts`. The `handle` hook runs per request. If driver spans disappear in production, check for imports shared with the bootstrap file or a bundler inlining a library before its hook can patch it.
- The Node adapter exposes a shutdown event. For serverless or edge adapters, follow the adapter's runtime and export lifecycle. Node SDK modules and direct ingest credentials belong on the server.
- Prerendered pages can execute during a build and then serve static output. Trigger a dynamic request to exercise runtime telemetry. Browser interactions and Web Vitals require a separate pipeline.
- Use the [Node.js guide](/docs/opentelemetry/nodejs) to add a logging bridge or custom counters. SvelteKit's spans describe framework operations. Driver or HTTP client instrumentation is needed where you want lower-level dependency spans.

See the [SvelteKit observability guide](https://svelte.dev/docs/kit/observability) and the [Node adapter lifecycle reference](https://svelte.dev/docs/kit/adapter-node#Graceful-shutdown).
