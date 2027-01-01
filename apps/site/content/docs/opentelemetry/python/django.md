---
title: Django
seoTitle: OpenTelemetry for Django and database queries
description: Trace Django middleware, views, and SQLite queries, and correlate Django application logs in Orvo.
updated: 2027-01-01
order: 2
---

# OpenTelemetry for Django

The Django instrumentor captures inbound requests and their resolved view routes. Install a database driver instrumentor as well to see how much time a view spends waiting for SQL.

## Install and configure

Use Python 3.12 or later with a virtual environment. The example uses Django's default SQLite database.

```sh
pip install django opentelemetry-distro opentelemetry-exporter-otlp-proto-http \
  opentelemetry-instrumentation-django opentelemetry-instrumentation-sqlite3 \
  opentelemetry-instrumentation-logging
django-admin startproject demo .
```

<!-- otel:otlp-env -->

For this local example, set `ALLOWED_HOSTS = ["localhost", "127.0.0.1"]` in `demo/settings.py`. Keep your deployed host allowlist specific to your service.

## Trace a view that executes SQL

Replace `demo/urls.py` with this file.

```python
import logging

from django.db import connection
from django.http import JsonResponse
from django.urls import path

logger = logging.getLogger("inventory")


def inventory(request):
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        value = cursor.fetchone()[0]
    logger.warning("Inventory query completed")
    return JsonResponse({"ready": value == 1})


urlpatterns = [path("inventory/", inventory)]
```

```sh
python manage.py migrate
DJANGO_SETTINGS_MODULE=demo.settings OTEL_LOGS_EXPORTER=otlp \
  opentelemetry-instrument python manage.py runserver --noreload
```

Request the view with `curl -fsS http://127.0.0.1:8000/inventory/`. The wrapper starts instrumentation before Django creates middleware and opens connections. In a manually instrumented project, configure `DJANGO_SETTINGS_MODULE` before calling the Django instrumentor, and instrument the database driver before it opens connections.

## Find the SQL operation

<!-- otel:verify-traces -->

Open the inventory request and look for a database child span. With an existing Django app, repeated query spans beneath one view can reveal an N+1 query pattern. Use the inventory message in **Logs** to open the corresponding trace. For an application using PostgreSQL, match the instrumentor to the driver you actually use, such as `opentelemetry-instrumentation-psycopg` for Psycopg 3.

## Deploy and troubleshoot

- `runserver` is for local verification. For Gunicorn, initialize programmatic providers and instrumentation within the worker before loading the WSGI app. Avoid preloading an application that opens database connections or initializes SDK batch processors in the master.
- If a trace has a Django server span and no SQL children, confirm that the driver instrumentation loaded before the connection pool or persistent connection was created.
- Django middleware can resolve users and sessions after the request enters the instrumentor. Add permitted request fields once they are available; avoid user names, session cookies, and SQL bind values.
- Django-managed background work needs its own instrumentation. See [Celery task tracing](/docs/opentelemetry/python/celery).

See the [Django instrumentor reference](https://opentelemetry-python-contrib.readthedocs.io/en/latest/instrumentation/django/django.html) and the [Python guide](/docs/opentelemetry/python).
