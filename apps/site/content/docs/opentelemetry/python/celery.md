---
title: Celery
seoTitle: OpenTelemetry for Celery tasks and workers
description: Propagate traces from Celery publishers to prefork workers, initialize exporters per process, and investigate task execution in Orvo.
updated: 2027-01-01
order: 4
---

# OpenTelemetry for Celery

Instrument the publisher and the worker to follow a job across the broker. The Celery instrumentor injects trace context in task headers when publishing and extracts it when executing the task.

## Install and configure

Use Python 3.10 or later on a POSIX host and a Redis broker. Start a disposable local broker if you need one.

```sh
pip install 'celery[redis]' opentelemetry-sdk opentelemetry-exporter-otlp-proto-http \
  opentelemetry-instrumentation-celery
docker run --rm -p 127.0.0.1:6379:6379 redis:7-alpine
```

<!-- otel:otlp-env -->

## Initialize telemetry in the worker child

Save this as `tasks.py`. The Celery command imports this module in the parent, but the SDK is only started after fork. The same module can be run directly to publish a job with a separate service name.

```python
import os
import time

from celery import Celery
from celery.signals import worker_process_init, worker_process_shutdown
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.celery import CeleryInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

app = Celery("tasks", broker=os.getenv("CELERY_BROKER_URL", "redis://127.0.0.1:6379/0"))
tracer = trace.get_tracer("jobs")


def start_telemetry():
    provider = TracerProvider(resource=Resource.create({}))
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    CeleryInstrumentor().instrument()
    return provider


@worker_process_init.connect
def configure_worker(**_):
    start_telemetry()


@worker_process_shutdown.connect
def flush_worker(**_):
    trace.get_tracer_provider().shutdown()


@app.task(name="jobs.reprice")
def reprice(item_id):
    with tracer.start_as_current_span("pricing.calculate"):
        time.sleep(0.2)
        return {"item_id": item_id, "price": 42}


if __name__ == "__main__":
    provider = start_telemetry()
    try:
        with tracer.start_as_current_span("pricing.enqueue"):
            reprice.delay(123)
    finally:
        provider.shutdown()
```

Run the worker and send a task from another terminal with the same OTLP variables.

```sh
celery -A tasks worker --pool=prefork --concurrency=1 --loglevel=info
```

```sh
OTEL_SERVICE_NAME=celery-publisher python tasks.py
```

## Follow a task across the broker

<!-- otel:verify-traces -->

Look for the worker service's run span with the `pricing.calculate` child. The trace should also show the publisher's `pricing.enqueue` operation under `celery-publisher`. If the worker completes the task but the requesting service is slow, compare time spent waiting for the worker to start with the duration of the task span itself.

## Deploy and troubleshoot

- For prefork, start each child's providers and instrumentor in `worker_process_init`. Keep that hook quick. The shutdown signal is best effort, so rely on normal periodic exports and allow workers time for warm shutdown.
- If traces split at the broker, check that the publisher also initializes instrumentation before calling `.delay()` and that any custom publisher preserves the message headers.
- This example exports traces. Install a Python logging bridge per worker for correlated task logs, and use a counter or histogram for executions and durations. Orvo's HTTP request metrics apply to server spans, while task execution is a separate signal.

See the [Celery instrumentor reference](https://opentelemetry-python-contrib.readthedocs.io/en/latest/instrumentation/celery/celery.html) and the [Python SDK guide](/docs/opentelemetry/python).
