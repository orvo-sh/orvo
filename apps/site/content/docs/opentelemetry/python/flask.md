---
title: Flask
seoTitle: OpenTelemetry for Flask and WSGI
description: Capture Flask route spans, blueprint context, and correlated application logs in Orvo.
updated: 2027-01-01
order: 3
---

# OpenTelemetry for Flask

The Flask instrumentor wraps WSGI request handling and records the matched Flask URL rule. A templated route like `/orders/<int:order_id>` groups requests together even when the order number changes.

## Install and configure

Use Python 3.10 or later and a virtual environment.

```sh
pip install flask opentelemetry-distro opentelemetry-exporter-otlp-proto-http \
  opentelemetry-instrumentation-flask opentelemetry-instrumentation-logging
```

<!-- otel:otlp-env -->

## Run an instrumented application factory

Create `app.py` with a blueprint and a small custom span.

```python
from flask import Blueprint, Flask, current_app
from opentelemetry import trace

orders = Blueprint("orders", __name__)
tracer = trace.get_tracer("orders")


@orders.get("/orders/<int:order_id>")
def get_order(order_id):
    with tracer.start_as_current_span("orders.lookup"):
        current_app.logger.warning("Order looked up")
        return {"id": order_id}


def create_app():
    app = Flask(__name__)
    app.register_blueprint(orders)
    return app
```

```sh
OTEL_LOGS_EXPORTER=otlp opentelemetry-instrument flask --app app:create_app run
```

Generate a request with `curl -fsS http://127.0.0.1:5000/orders/42`.

<!-- otel:verify-traces -->

Find the templated server route and open the `orders.lookup` child span. Compare it with the server span to see how much duration is outside the view's lookup. Check **Logs** for the warning with its **Trace** link.

## Deploy and troubleshoot

- With an explicit SDK setup, use `FlaskInstrumentor().instrument_app(app)` in the factory once for each Flask instance. Initialize the SDK once per worker and avoid also wrapping the same app with ASGI or WSGI server instrumentation.
- Configure `OTEL_PYTHON_FLASK_EXCLUDED_URLS` with regexes for noisy health checks if needed. Keep instrumented routes templated and avoid adding query strings to metric labels.
- Bring your own database or HTTP client instrumentor for downstream spans. WSGI middleware covers inbound requests and cannot trace arbitrary work started in an unrelated thread without context propagation.

See the [Flask instrumentor reference](https://opentelemetry-python-contrib.readthedocs.io/en/latest/instrumentation/flask/flask.html) and the [Python guide](/docs/opentelemetry/python).
