---
title: Python
seoTitle: OpenTelemetry Python setup guide
description: Export Python traces, metrics, and correlated logs to Orvo via opentelemetry-instrument or the OTLP HTTP SDK.
updated: 2026-12-31
order: 4
previous: opentelemetry/go
next: opentelemetry/java
---

# Python

Instrument Python services either with zero-code `opentelemetry-instrument` auto-instrumentation or explicitly with the `opentelemetry-exporter-otlp-proto-http` SDK.

## Configure environment variables

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
```

## Option 1: Zero-code auto-instrumentation (recommended)

Install the distro, HTTP/protobuf exporter, and framework packages detected in your environment:

```bash
pip install opentelemetry-distro opentelemetry-exporter-otlp-proto-http
opentelemetry-bootstrap -a install
```

Enable Python `logging` export and run your server under `opentelemetry-instrument`:

```bash
export OTEL_PYTHON_LOGGING_AUTO_INSTRUMENTATION_ENABLED=true
opentelemetry-instrument --logs_exporter otlp uvicorn app:app --host 0.0.0.0 --port 8000
```

## Option 2: Programmatic SDK setup

Install the SDK and HTTP/protobuf exporter:

```bash
pip install opentelemetry-sdk opentelemetry-exporter-otlp-proto-http
```

Initialize traces, metrics, and Python `logging` correlation with a shared `Resource` and `atexit` shutdown:

```python
import atexit
import logging
from opentelemetry import metrics, trace
from opentelemetry._logs import set_logger_provider
from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk._logs import LoggerProvider, LoggingHandler
from opentelemetry.sdk._logs.export import BatchLogRecordProcessor
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

resource = Resource.create({})

tracer_provider = TracerProvider(resource=resource)
tracer_provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
trace.set_tracer_provider(tracer_provider)

meter_provider = MeterProvider(
    resource=resource,
    metric_readers=[PeriodicExportingMetricReader(OTLPMetricExporter())],
)
metrics.set_meter_provider(meter_provider)

logger_provider = LoggerProvider(resource=resource)
logger_provider.add_log_record_processor(BatchLogRecordProcessor(OTLPLogExporter()))
set_logger_provider(logger_provider)

handler = LoggingHandler(level=logging.INFO, logger_provider=logger_provider)
logging.getLogger().addHandler(handler)
logging.getLogger().setLevel(logging.INFO)


def shutdown_telemetry() -> None:
    tracer_provider.shutdown()
    meter_provider.shutdown()
    logger_provider.shutdown()


atexit.register(shutdown_telemetry)
```

Passing `{}` to `Resource.create({})` automatically merges `OTEL_SERVICE_NAME` and `OTEL_RESOURCE_ATTRIBUTES` from your environment.

## Troubleshooting

- **gRPC connection errors on port `4317`.** Install `opentelemetry-exporter-otlp-proto-http` (not only `opentelemetry-exporter-otlp-proto-grpc`) and keep `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf`.
- **Gunicorn or Celery workers stop exporting after fork.** Initialize OpenTelemetry in a `post_fork` / `worker_process_init` hook rather than before `fork()`.
- **Short-lived scripts exit empty.** Ensure `atexit.register(shutdown_telemetry)` runs (or call `shutdown_telemetry()` explicitly) before exit.
- **Log messages appear without a `Trace` link.** Emit logs through Python's `logging` module inside an active span with `LoggingHandler` attached rather than bare `print()`.

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Check Python framework spans, logs, and `$request.*` metrics.
- [Logs](/docs/product/logs): Filter Python `status` severities and follow `Trace` links.
- [Metrics](/docs/product/metrics): Explore explicit-bucket histograms and `$request.duration`.
