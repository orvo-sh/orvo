---
title: Python
seoTitle: OpenTelemetry for Python scripts and applications
description: Export Python spans, metrics, and correlated logging from a standalone script, or use Python's zero-code instrumentors.
updated: 2027-01-01
order: 4
---

# OpenTelemetry for Python

Use the Python SDK for standalone scripts, CLIs, and workers. If an OpenTelemetry instrumentor exists for a server, database driver, or HTTP client, you can also use the zero-code launcher to initialize it.

<!-- otel:framework-links -->

## Install and configure

Use Python 3.10 or later in a virtual environment.

```sh
pip install opentelemetry-sdk opentelemetry-exporter-otlp-proto-http opentelemetry-instrumentation-logging
```

<!-- otel:otlp-env -->

## Run a framework-free script

Create `job.py`. The three SDK providers share a resource with `OTEL_SERVICE_NAME` and `OTEL_RESOURCE_ATTRIBUTES`. The logging handler attaches trace and span IDs while an active span is in context.

```python
import logging

from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.logging.handler import LoggingHandler
from opentelemetry.sdk._logs import LoggerProvider
from opentelemetry.sdk._logs.export import BatchLogRecordProcessor
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

resource = Resource.create({})
traces = TracerProvider(resource=resource)
traces.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
metrics = MeterProvider(
    resource=resource,
    metric_readers=[PeriodicExportingMetricReader(OTLPMetricExporter())],
)
logs = LoggerProvider(resource=resource)
logs.add_log_record_processor(BatchLogRecordProcessor(OTLPLogExporter()))

logger = logging.getLogger("billing")
logger.setLevel(logging.INFO)
logger.addHandler(LoggingHandler(logger_provider=logs))
completed = metrics.get_meter("billing").create_counter("billing.jobs.completed")

try:
    with traces.get_tracer("billing").start_as_current_span("billing.reconcile"):
        completed.add(1)
        logger.info("Reconciliation completed")
finally:
    for provider in (traces, metrics, logs):
        provider.shutdown()
```

Run `python job.py`.

<!-- otel:verify-traces -->

Check **Metrics** for `billing.jobs.completed` and **Logs** for the reconciliation message. Open the message's **Trace** link to find `billing.reconcile`.

## Use zero-code instrumentation for supported libraries

Install your application first, then install the distro and detected instrumentation. For repeatable deployments, specify the instrumentors you use in your dependencies rather than rerunning bootstrap at startup.

```sh
pip install opentelemetry-distro opentelemetry-exporter-otlp-proto-http
opentelemetry-bootstrap -a install
OTEL_LOGS_EXPORTER=otlp opentelemetry-instrument python your_app.py
```

Use either the launcher or programmatic provider registration in a process. If you register providers yourself and libraries use the global APIs, set the tracer, meter, and logger providers before instrumenting clients. Use W3C propagation when serializing work across a process or broker boundary.

## Deploy and troubleshoot

- Initialize the SDK in the serving worker when using process forking. See [Celery](/docs/opentelemetry/python/celery) for an explicit post-fork setup.
- Verify with a single process first. If spans appear and logs are missing, check that the Python `logging` handler is attached, the logger's level admits the records, and its exporter is enabled.
- Allow SDK shutdown to finish in short scripts and give long-running workers time to drain before terminating them.

See the [Python instrumentation reference](https://opentelemetry.io/docs/languages/python/instrumentation/) and [Collector setup](/docs/opentelemetry/collector).
