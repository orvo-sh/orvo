---
title: FastAPI
seoTitle: OpenTelemetry for FastAPI
description: Instrument FastAPI requests, outgoing HTTPX calls, and correlated Python logs with OTLP export to Orvo.
updated: 2027-01-01
order: 1
---

# OpenTelemetry for FastAPI

Use the FastAPI and HTTPX instrumentors to trace incoming ASGI requests and outgoing HTTP calls. This example adds a slow route and calls a second local endpoint so the trace has a predictable child operation.

## Install and configure

Use Python 3.10 or later in a virtual environment. Install the instrumentors with the application dependencies.

```sh
pip install fastapi uvicorn httpx opentelemetry-distro opentelemetry-exporter-otlp-proto-http \
  opentelemetry-instrumentation-fastapi opentelemetry-instrumentation-httpx \
  opentelemetry-instrumentation-logging
```

<!-- otel:otlp-env -->

## Run an instrumented ASGI application

Save this as `app.py`.

```python
import asyncio
import logging

import httpx
from fastapi import FastAPI

app = FastAPI()
logger = logging.getLogger("orders")


@app.get("/health")
async def health():
    return {"ok": True}


@app.get("/orders/{order_id}")
async def get_order(order_id: int):
    await asyncio.sleep(0.25)
    async with httpx.AsyncClient() as client:
        upstream = await client.get("http://127.0.0.1:8000/health")
        upstream.raise_for_status()
    logger.warning("Demo order lookup completed", extra={"order.id": order_id})
    return {"id": order_id}
```

```sh
OTEL_LOGS_EXPORTER=otlp opentelemetry-instrument uvicorn app:app --host 127.0.0.1 --port 8000
```

From another terminal, run `curl -fsS http://127.0.0.1:8000/orders/42`.

The launcher initializes the SDK before Uvicorn imports the app. If you configure providers in code, call `FastAPIInstrumentor.instrument_app(app)` once before the app serves requests and initialize `HTTPXClientInstrumentor` before creating clients. Use one setup path per process. For a real dependency, reuse an `AsyncClient` owned by the application lifespan.

## Verify traces and logs

<!-- otel:verify-traces -->

Open the GET span for `/orders/{order_id}`. The request should take at least 250 ms and contain an HTTPX client span for the quick `/health` call. Compare their timings to distinguish application work from dependency latency. In **Telemetry → Logs**, look for “Demo order lookup completed” and open its **Trace** link. Look in **Metrics** for HTTP instruments emitted by your installed ASGI instrumentation and Orvo's trace-derived request metrics.

<figure>
  <img src="/docs/screenshots/opentelemetry/fastapi-trace.webp" alt="Orvo waterfall showing a FastAPI orders request, its HTTPX GET span, and the downstream health request" width="2400" height="920" loading="lazy" />
  <figcaption>The orders route spends most of its time before the HTTPX call. The same trace contains the downstream health request.</figcaption>
</figure>

## Deploy and troubleshoot

- If Uvicorn reload or multiple workers make startup unclear, first verify with one worker and reload disabled. In a pre-fork deployment, initialize programmatic exporters in each worker.
- FastAPI instrumentation captures ASGI request handling. For a database child span, add instrumentation for the actual client and initialize it before constructing the connection pool.
- For work that outlives a request, propagate context at the scheduling boundary and start a separate span for the work. Use the [Celery guide](/docs/opentelemetry/python/celery) when a broker separates publisher and worker.
- Prefer route templates and avoid exporting bodies, authorization headers, or unbounded identifiers as metric dimensions.

See the [FastAPI instrumentor reference](https://opentelemetry-python-contrib.readthedocs.io/en/latest/instrumentation/fastapi/fastapi.html) and [OpenTelemetry for Python](/docs/opentelemetry/python) for SDK configuration.
