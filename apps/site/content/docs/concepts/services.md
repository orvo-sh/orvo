---
title: Services
seoTitle: Services and service.name in OpenTelemetry
description: How Orvo uses service.name, instrumentation scopes, and external dependency attributes across telemetry views.
updated: 2026-12-31
order: 2
previous: concepts/telemetry
next: concepts/environments
---

# Services

Orvo uses the OpenTelemetry `service.name` resource attribute to identify which executable, worker, or API emitted each log, span, and metric point inside an app.

## How `service.name` behaves across Orvo

| Surface | Field / filter key | Behavior |
| --- | --- | --- |
| [Logs](/docs/product/logs) | **Service** column · `service` filter | Extracted from resource `service.name`. Empty values render as `—` in the table. |
| [Traces](/docs/product/traces) | **Service(s)** column · `service.name` filter | Shows the primary service plus `(+N)` when a trace spans multiple services. |
| [Service map](/docs/product/service-map) | Instrumented nodes | Built from `service.name` and cross-service `parent_span_id` links. |
| [Metrics](/docs/product/metrics) | Grouped by service | Metrics explorer always groups time series by `service.name` (up to `8` series; empty becomes `unknown service`). |
| [Alerts](/docs/product/alerts) | `service.name` scope filter | **Only include** or **Exclude** up to `50` service names per rule. |
| [Deployments](/docs/product/deployments) | `service` field | Must match `service.name` **exactly** for before/after comparisons and per-panel dashboard markers. |

## Apps vs. services vs. scopes

- **App:** An isolated workspace in Orvo with its own ingestion keys, dashboards, alerts, and incidents. Use separate apps for separate products or teams, not separate microservices of the same application.
- **Service (`service.name`):** One deployable component of an app (for example `checkout-api` or `payments-worker`). Keep `service.name` stable across deployments; do not embed container IDs, hostnames, or environment names inside `service.name`.
- **Instrumentation scope (`scope.name` / `scope.version`):** Identifies the library or module emitting telemetry inside a service (such as `@opentelemetry/instrumentation-express` or `checkout.payments`). Filterable in Logs, Traces, and Alerts via `scope.name` and `scope.version`.

## External dependencies

Outgoing `Client` (`kind = 3`) and `Producer` (`kind = 4`) spans that do not hit another instrumented Orvo service represent external dependencies (databases, queues, third-party APIs). Orvo derives their identity (`dependency.name` in Traces and external nodes in [Service map](/docs/product/service-map)) in precedence order from:

1. `peer.service`
2. `server.address`
3. `net.peer.name`
4. `http.host`
5. Hostname of `url.full` or `http.url` (paths, query strings, and credentials are stripped)
6. `db.system.name` or `db.system`
7. `messaging.system`

## Next steps

- [Service map](/docs/product/service-map): Inspect the live dependency graph, **Find service** search, and **View traces** links.
- [Environments](/docs/concepts/environments): Separate production and staging services with `deployment.environment.name`.
- [Attributes](/docs/concepts/attributes): Structure resource, scope, and signal attributes cleanly.
- [Deployments](/docs/product/deployments): Match CI/CD `service` strings to `service.name`.
