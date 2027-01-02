---
title: Next.js
seoTitle: OpenTelemetry for Next.js App Router
description: Export Next.js App Router spans from the Node.js runtime using its instrumentation register hook and inspect route latency in Orvo.
updated: 2027-01-01
order: 4
---

# OpenTelemetry for Next.js

Next.js has built-in server spans for the App Router. Start an OpenTelemetry SDK in the framework's `register()` hook to export them. The following setup targets a Next.js server running in the Node.js runtime.

## Install and configure

Use an existing App Router project on Next.js 15 or newer and Node.js 22 or newer. Put these files in `src/` if the application uses `src/app/`; otherwise put them beside the root `app/` directory.

```sh
npm install @opentelemetry/api @opentelemetry/sdk-node
```

<!-- otel:otlp-env -->

## Register the Node SDK

Create `instrumentation.ts`.

```typescript
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation.node');
  }
}
```

Create `instrumentation.node.ts`.

```typescript
import { NodeSDK } from '@opentelemetry/sdk-node';

const sdk = new NodeSDK();
sdk.start();
```

For a production deployment that manages its own Node process, stop serving requests and await `sdk.shutdown()` through that process's shutdown lifecycle. Hosted platforms may provide their own exporter and runtime lifecycle. Use one SDK registration per runtime.

## Add a dynamic route

Create `app/api/quote/route.ts` (or `src/app/api/quote/route.ts`).

```typescript
import { trace } from '@opentelemetry/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return trace.getTracer('quotes').startActiveSpan('quote.calculate', async (span) => {
    try {
      await new Promise((resolve) => setTimeout(resolve, 120));
      return Response.json({ currency: 'USD' });
    } finally {
      span.end();
    }
  });
}
```

Run `npx next dev`. Send `curl -fsS http://127.0.0.1:3000/api/quote` from another terminal. Validate with `next build` and `next start` before deploying because prerendering, caching, and runtime placement change which requests execute server code.

<!-- otel:verify-traces -->

Look for the server's request and route handler spans with the `quote.calculate` child. The custom span measures the work in your route. Compare it with the whole request to see time spent elsewhere in the pipeline.

## Runtime and deployment details

- This SDK uses Node APIs. For Edge routes and middleware, use an exporter supported by the platform's Edge runtime. Client-side instrumentation requires a separate browser pipeline. Keep the Orvo ingestion key on the server.
- Prefer Next.js' native spans for server-rendered pages, route handlers, and instrumented fetches. Turn on `NEXT_OTEL_VERBOSE=1` briefly when you need the additional framework spans. Add instrumentation for a database only if the instrumentation can see how the driver is loaded.
- Framework traces alone do not bridge application logs or create custom instruments. Use the [Node.js guide](/docs/opentelemetry/nodejs) for metrics and programmatic log export. Set batch timeouts or use a platform collector if the platform freezes instances between requests.

See the [Next.js OpenTelemetry guide](https://nextjs.org/docs/app/guides/open-telemetry).
