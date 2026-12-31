---
title: How to set up OpenTelemetry in SvelteKit
description: Set up OpenTelemetry in a SvelteKit Node server, trace slow requests, capture errors, and export traces, metrics and logs over OTLP.
date: 2026-12-31
author: Decie
category: Guides
cover: /blog/images/sveltekit-opentelemetry-tracing.webp
coverAlt: An illustrative crayon trace waterfall with connected blue bars and a long orange span.
coverWidth: 2400
coverHeight: 1260
featured: true
---

AI makes it easier to ship software. It doesn't make that software easier to understand when something goes wrong. You still need to know what your code is doing once it's running, not just what you intended it to do.

A customer says checkout is slow. You open your server logs and find a request that took 400ms. Great, but what happened during those 400ms? Did your database query take too long? Was it the call to the shipping provider? Did something else happen before the request even reached that part of the code?

You could put a `console.time()` around each operation you suspect, redeploy and wait for the problem to happen again. What I'd rather have is a record of the request with timings for the individual bits of work. That's a trace.

One of the nice things about SvelteKit is that it already knows when its server hooks, load functions and endpoints run. You don't have to write code to time all of those yourself. There's a built-in way to collect those timings using OpenTelemetry (OTel).

We'll start with one server endpoint, deliberately make it slow, and look at the resulting trace. Then we'll send it to an OpenTelemetry Collector. I'll also show how to attach a log and a metric to the same bit of application code.

All of this runs on the server. It won't measure your Svelte components rendering in the browser or things like Largest Contentful Paint.

## What you need

An existing SvelteKit application and Node.js 22 or newer. I tested the examples with SvelteKit 2.60.1, `@sveltejs/adapter-node` 5.5.4 and the OpenTelemetry Node SDK 0.218.0. The SvelteKit 3 configuration is shown separately below because the configuration moved in that release; the runnable example was tested on Kit 2.

Install the SDK and API:

```bash
npm install @opentelemetry/api@1.9.1 @opentelemetry/sdk-node@0.218.0
```

The API is what you use to create spans in your code. The SDK is what keeps track of them, decides which to sample and exports the completed data somewhere. Installing the API alone won't get a trace out of your application.

Use the Node adapter. If you don't have it in your Kit 2 app already:

```bash
npm install -D @sveltejs/adapter-node@5.5.4
```

If you deploy to another runtime (Cloudflare Workers, for instance), don't copy the Node-specific SDK initialization or shutdown code below. The runtime matters.

## Enable tracing in SvelteKit

On SvelteKit 2, update your `svelte.config.js` with these two flags. Keep the rest of your existing configuration.

```js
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

If your project is already on **SvelteKit 3**, use its matching Node adapter and put the configuration in `vite.config.ts` instead:

```ts
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    sveltekit({
      adapter: adapter(),
      tracing: { server: true }
    })
  ]
});
```

Kit 3 no longer needs the separate experimental instrumentation flag. It detects the instrumentation file automatically. From here, the file we're interested in is the same on both versions.

Create `src/instrumentation.server.ts`:

```ts
import { NodeSDK } from '@opentelemetry/sdk-node';

const sdk = new NodeSDK();
sdk.start();

process.once('sveltekit:shutdown', () => {
  void sdk.shutdown().catch((error) => {
    console.error('OpenTelemetry shutdown failed', error);
  });
});
```

Why not initialize the SDK in `hooks.server.ts`? You want the SDK to start **before** the application code loads. SvelteKit's adapter runs `instrumentation.server.ts` specifically for this purpose. The `handle` hook, on the other hand, runs for requests. Starting an SDK there would repeatedly try to register global providers. If you're instrumenting database drivers or other dependencies that are patched when they load, initializing too late can also leave you with missing spans.

Start the SDK once. Don't also preload another Node SDK through a start script or a platform's auto-instrumentation agent unless you've deliberately configured one to own that setup.

The shutdown handler uses the Node adapter's shutdown event, which is emitted after the HTTP server finishes closing. It asks the SDK to flush pending telemetry before the process exits. You don't want to call `sdk.shutdown()` at the end of a request.

Notice that we haven't specified an exporter in the SDK constructor. That means we can choose where to send telemetry at runtime using the standard OpenTelemetry environment variables, without changing the code.

## Trace a slow endpoint

Let's make an endpoint that returns a shipping quote at `/api/quote`. The 350ms delay stands in for a third-party API call; we're not actually contacting one. We'll include a way to make the operation fail so we can check the error in the trace as well.

Create `src/routes/api/quote/+server.ts`:

```ts
import { SpanStatusCode, trace } from '@opentelemetry/api';
import type { RequestHandler } from './$types';

const tracer = trace.getTracer('checkout');

export const GET: RequestHandler = async ({ url }) => {
  try {
    const shipping = await tracer.startActiveSpan('shipping.quote', async (span) => {
      try {
        await new Promise((resolve) => setTimeout(resolve, 350));

        if (url.searchParams.get('fail') === '1') {
          throw new Error('Shipping provider unavailable');
        }

        return 5;
      } catch (error) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        if (error instanceof Error) span.recordException(error);
        throw error;
      } finally {
        span.end();
      }
    });

    return Response.json({ shipping });
  } catch {
    return Response.json({ error: 'Could not calculate shipping' }, { status: 502 });
  }
};
```

A span represents an operation with a start and an end time. A trace is a collection of those spans linked by IDs, so you can see how the work in a request is structured.

SvelteKit creates its own spans around the request and its resolution. When our handler runs, there's already an active span. Calling `startActiveSpan()` creates a child span, makes it active for the callback, and lets any nested work pick up that context too. No need to generate a new trace ID yourself or pass one down every function call.

`startSpan()` also creates a span, but it doesn't automatically make it active. For example, if you were to use it around a database call, the database driver's instrumentation could still attach its span to the previous active context rather than the database operation you intended to wrap.

We end our span in `finally` so it ends whether the calculation succeeds or fails. We mark a failure explicitly and record the exception. Be careful with exception recording in a real application: error messages and stack traces can contain data you don't want to export. The error in this example is deliberately fixed text.

## Look at a real trace without a backend

Before signing up for an observability service or setting up a Collector, let's check that the spans actually exist. It makes debugging the setup much easier: if the console exporter works but the network exporter doesn't, you know where to look.

Build the app and start the actual Node adapter output:

```bash
npm run build

HOST=127.0.0.1 PORT=3000 ORIGIN=http://127.0.0.1:3000 \
OTEL_SERVICE_NAME=sveltekit-demo \
OTEL_RESOURCE_ATTRIBUTES='deployment.environment.name=development,service.version=demo-v1' \
OTEL_TRACES_EXPORTER=console \
OTEL_METRICS_EXPORTER=none \
OTEL_LOGS_EXPORTER=none \
OTEL_BSP_SCHEDULE_DELAY=100 \
node build
```

The variables need to reach the running Node process. Putting them in an arbitrary `.env` file isn't enough unless your process actually loads that file. Don't make private configuration public using a `PUBLIC_` prefix.

We're starting with traces only, so metrics and logs are disabled. The reduced batch delay just helps us see results quickly in this test.

In another terminal, make two requests:

```bash
curl -i http://127.0.0.1:3000/api/quote
curl -i 'http://127.0.0.1:3000/api/quote?fail=1'
```

The first returns HTTP 200 and `{"shipping":5}`. The second returns HTTP 502 and `{"error":"Could not calculate shipping"}`. Go back to the terminal running the server. You'll see the SDK print spans as they finish.

The console output is quite verbose, so here are the actual relevant timings from my local fixture, reconstructed from its trace and parent span IDs:

| Span | Successful request | Failed request |
| --- | ---: | ---: |
| `sveltekit.handle.root` | 353.80ms | 351.00ms |
| ↳ `sveltekit.resolve` | 353.18ms | 350.74ms |
| ↳ `shipping.quote` | 350.68ms | 350.21ms |

The final row is nested beneath `sveltekit.resolve`, which is itself nested beneath the root. All three spans of each request shared one trace ID. The failed request had a different trace ID from the successful one.

For the failed trace, `shipping.quote` also had status code 2 (OpenTelemetry's error status), an exception event, and the enclosing resolve span had `http.response.status_code = 502`. Interestingly, in this Kit 2 fixture the framework spans themselves had unset OTel status even on that failed request. The explicit error status on our custom span is useful precisely because a bad HTTP response doesn't guarantee that every span around it will be marked as an error.

The duration value printed by this console exporter is in microseconds. Divide it by 1,000 for milliseconds. And don't add the three durations together: the outer spans include the time spent in their children.

Our quote took up nearly the entire request. If it had been a real external API, I'd investigate that API or the network call first, rather than looking for a faster SvelteKit renderer.

## Export traces over OTLP

The console isn't much use once you've deployed your app and want to look at requests from yesterday or compare multiple services.

OpenTelemetry Protocol (OTLP) is how your SDK sends that data to a Collector or a compatible backend. An SDK runs in your application. A Collector receives and can process or forward signals outside your application. It isn't a database or a trace viewer by itself.

For a local Collector, create `otel-collector.yaml`:

```yaml
receivers:
  otlp:
    protocols:
      http:
        endpoint: 0.0.0.0:4318

exporters:
  debug:
    verbosity: detailed

service:
  pipelines:
    traces:
      receivers: [otlp]
      exporters: [debug]
    metrics:
      receivers: [otlp]
      exporters: [debug]
    logs:
      receivers: [otlp]
      exporters: [debug]
```

Run the Collector separately in Docker. The port mapping exposes it only on your local machine. This debug pipeline is for development, not a production collector.

```bash
docker run --rm \
  -p 127.0.0.1:4318:4318 \
  -v "$PWD/otel-collector.yaml:/etc/otelcol/config.yaml:ro" \
  otel/opentelemetry-collector:0.167.0
```

Now stop the SvelteKit process and restart it with an OTLP exporter instead of the console exporter:

```bash
HOST=127.0.0.1 PORT=3000 ORIGIN=http://127.0.0.1:3000 \
OTEL_SERVICE_NAME=sveltekit-demo \
OTEL_RESOURCE_ATTRIBUTES='deployment.environment.name=development,service.version=demo-v1' \
OTEL_TRACES_EXPORTER=otlp \
OTEL_METRICS_EXPORTER=none \
OTEL_LOGS_EXPORTER=none \
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf \
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 \
node build
```

Make the same `curl` requests from before. Allow a few seconds for the SDK to batch the completed spans. You should now see them in the Collector's debug output rather than in the application terminal.

I tested the export from the built SvelteKit app against a local HTTP receiver rather than the Docker image itself. It sent protobuf to `POST /v1/traces` with the expected service name and span in the payload. The Collector configuration above follows its standard OTLP HTTP and debug exporter setup.

If you're sending directly to an observability backend, you can skip the Collector. Use its OTLP base endpoint instead, and configure whatever server-side authorization it expects (for example, `OTEL_EXPORTER_OTLP_HEADERS='Authorization=Bearer YOUR_TOKEN'` if it uses bearer tokens).

One small but important detail with OTLP over HTTP: when you use `OTEL_EXPORTER_OTLP_ENDPOINT`, the SDK adds `/v1/traces` for you. If you use `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, the value is used as-is, so provide the full path. A wrong choice here is a particularly annoying way to spend half an hour staring at an empty dashboard.

## Add a metric and a correlated log

The trace tells us what happened to a particular request. If we want to see whether shipping quotes are becoming slower over the course of an afternoon, a metric is more useful. A histogram lets us record the distribution of quote durations rather than storing every duration as a log line.

A log is different again. It might tell us something about an individual operation in more detail. The useful thing is being able to link that log back to the trace.

We can do both in the handler we already have. The metrics API is included in the API package. For the explicit logging example, install the logs API too:

```bash
npm install @opentelemetry/api-logs@0.218.0
```

In `+server.ts`, update the imports and create the instruments once, alongside the tracer:

```ts
import { metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';
import type { RequestHandler } from './$types';

const tracer = trace.getTracer('checkout');
const meter = metrics.getMeter('checkout');
const quoteDuration = meter.createHistogram('shipping.quote.duration', { unit: 'ms' });
const logger = logs.getLogger('checkout');
```

Then change three lines inside the existing `startActiveSpan` callback:

```ts
const shipping = await tracer.startActiveSpan('shipping.quote', async (span) => {
  const started = performance.now();

  try {
    await new Promise((resolve) => setTimeout(resolve, 350));

    if (url.searchParams.get('fail') === '1') {
      throw new Error('Shipping provider unavailable');
    }

    logger.emit({
      severityNumber: SeverityNumber.INFO,
      body: 'Shipping quote calculated'
    });
    return 5;
  } catch (error) {
    span.setStatus({ code: SpanStatusCode.ERROR });
    if (error instanceof Error) span.recordException(error);
    throw error;
  } finally {
    quoteDuration.record(performance.now() - started);
    span.end();
  }
});
```

Rebuild the application and use the same OTLP environment as before, but change these two variables:

```bash
OTEL_METRICS_EXPORTER=otlp
OTEL_LOGS_EXPORTER=otlp
```

This time you should see all three signals. Metric exports happen periodically, so don't expect the histogram to appear immediately after a request. For a local test you can temporarily set `OTEL_METRIC_EXPORT_INTERVAL=5000` to export every five seconds.

I checked this expanded fixture with the console exporters as well as a loopback OTLP receiver. The emitted log contained the active trace and span IDs, the metric appeared as a histogram with unit `ms`, and the receiver got requests at `/v1/traces`, `/v1/metrics` and `/v1/logs`. No production telemetry was sent.

The log is just a demo. In a production application I wouldn't log every successful quote unless that message served a purpose. And I wouldn't put a trace ID or user ID in a metric attribute: you'd create a different metric time series for essentially every request.

Plain `console.log()` calls aren't automatically exported by this setup. Use the explicit logging API demonstrated here, or configure a bridge for a supported structured logger. Likewise, the built-in SvelteKit spans tell you about framework work, not every low-level HTTP or database operation. You can add instrumentation for particular dependencies once you decide which signals you actually need.

## A few decisions to make before deploying

**Name your service once, version it on every release.** `service.name` should identify the application (say, `checkout-web`), not today's deployment. `service.version` should identify the build that's actually running. Give your deployment process the version or Git SHA and use it to set the full runtime environment, for example:

```bash
OTEL_SERVICE_NAME=checkout-web
OTEL_RESOURCE_ATTRIBUTES='deployment.environment.name=production,service.version=a1b2c3d'
```

These are resource attributes, attached to your telemetry rather than to an individual operation. That way, when latency changes after a release, you can distinguish the old version from the new one without creating a new service for every deploy.

**Don't guess at sampling.** For a small service I would start by collecting all the traces and measuring how much telemetry it's sending. If volume becomes too high, you can configure the SDK, for instance:

```bash
OTEL_TRACES_SAMPLER=parentbased_traceidratio
OTEL_TRACES_SAMPLER_ARG=0.1
```

That means the root sampler selects roughly 10% of traces, with children respecting the parent's sampling decision. The trade-off is that a rare failure may be in the other 90%. Head sampling can't know whether a request will fail before it runs. If you need to keep all errors or anomalously slow requests, look at collecting full traces and making that decision in a Collector after the spans have arrived.

**Don't lose the last batch when deploying.** The shutdown hook in our initialization file matters because production SDKs usually batch exports. I verified it by using a 60-second batch delay, sending the two requests and stopping the built Node server immediately. All six completed spans still reached the console exporter during shutdown. Give your process time to shut down gracefully; a hard kill can't run that handler.

**Look at what gets exported.** URLs, default resource detectors, span attributes and exception events can all carry information you didn't deliberately add. Don't put passwords, request bodies or private customer data into telemetry. Keep backend tokens in your server's secret manager, use TLS off the machine, and restrict access to the data.

## If you still don't see any data

- **Nothing with the console exporter?** Check your SvelteKit version and tracing flags, the exact location of `instrumentation.server.ts`, that you're running the freshly built server, and that your sampler isn't dropping every trace. Hitting a prerendered page won't exercise the server-side route you want.
- **Console works, OTLP doesn't?** Verify the endpoint, protocol and port. HTTP/protobuf typically uses 4318; gRPC typically uses 4317. Check whether your endpoint variable is generic or signal-specific, and whether your authorization header is accepted. Temporarily set `OTEL_LOG_LEVEL=debug` at startup to expose SDK diagnostics; undo it once the issue is resolved.
- **Spans are split into different traces?** Check that manually created work runs inside the active span and that instrumentation is initialized early. Crossing a service boundary also requires propagation of the trace context, usually through a `traceparent` header; a new span in another process isn't enough on its own.
- **Metrics or logs are missing?** Confirm their exporters aren't still set to `none`, and that you're actually recording the instrument or emitting the log. Give the exporters time to flush. Enabling all three doesn't automatically turn arbitrary code into useful telemetry.
- **You see duplicates?** Check whether you're starting two SDKs, or recording a second manual span for work that an existing instrumentation already covers.

The [SvelteKit observability docs](https://svelte.dev/docs/kit/observability), its [Kit 3 migration guide](https://svelte.dev/docs/kit/migrating-to-sveltekit-3), the [OpenTelemetry JS SDK documentation](https://opentelemetry.io/docs/languages/js/) and the [OTLP exporter specification](https://opentelemetry.io/docs/specs/otel/protocol/exporter/) are useful references when you change versions or adapters.

## Where to go from here

I'd get this working on one actual staging route before instrumenting the rest of your application. Send a successful request and a failed one, check that the service and version are correct, and make sure you can follow the work from the request down to the operation that failed. That's a useful foundation to build on. Add spans when they help you answer a question you couldn't answer before, not just because there is another function you could wrap.

A debug Collector is fine for checking the setup, but when you are diagnosing a production issue, you need to be able to go back and find a particular request. If you haven't chosen a backend yet, [Orvo](/) gives you a place to keep all three OpenTelemetry signals together. I'd start with the two quote requests from this guide. Open the failed trace to inspect the shipping span and its exception, then use the successful request's trace ID to find the log you emitted.

You can do that without rewriting any of the instrumentation above. Set `OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh` and `OTEL_EXPORTER_OTLP_HEADERS='Authorization=Bearer YOUR_INGESTION_KEY'`, using an ingestion key from your Orvo app's Settings.
