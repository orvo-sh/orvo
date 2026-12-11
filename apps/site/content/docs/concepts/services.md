---
title: Services
description: Learn how Orvo groups telemetry by service.
order: 2
previous: concepts/telemetry
next: concepts/environments
---
# Services

A service is the unit Orvo uses to group related telemetry from one app, API, worker, or job runner.

## Why it matters

Most investigations start by narrowing down to the service that owns the problem.

If your service naming is inconsistent, queries become noisy and cross-service traces are harder to read.

## How Orvo uses it

Orvo reads the service name from OpenTelemetry resource attributes. In practice, that means you should set a clear value for `service.name` or your SDK's equivalent configuration.

Good service names are:

- Stable
- Human-readable
- Close to how your team talks about the system

Examples:

- `cartlane-web`
- `checkout-api`
- `payments-worker`
- `inventory-api`

## Example

If a request moves through `cartlane-web`, `checkout-api`, and `payments-worker`, Orvo can show:

- Logs for each service
- Trace spans grouped by service
- Metrics filtered to one service or compared across services

## Service map

Open **Service map** in the sidebar (see [Service map](/docs/product/service-map)) to see the connections observed in traces for the selected time range. Click a service to inspect its span count, errors, p95 latency, and upstream and downstream connections in the right panel. **View traces** opens matching traces in the same time window.

Outgoing client and producer spans can also reveal external APIs, databases, and messaging systems. Orvo identifies these destinations from attributes such as `peer.service`, `server.address`, `net.peer.name`, `url.full`, and their older equivalents. External nodes are labeled **External**. Their latency and errors describe what the calling service observed, rather than the remote system's internal health. A traced receiver is shown as a service instead of a duplicate external node.

Use the page menu to find a service, show or hide external dependencies, or refresh the map. Drag to pan, scroll or pinch to zoom, and use the fit control to bring the map into view. The map shows up to 50 instrumented services, 50 external dependencies, and 100 connections; a notice appears when results are limited. Missing instrumentation and sampling can leave connections absent.

Recognised database and messaging systems show their technology logos. Instrumented services show a runtime logo when their metadata identifies one consistently. Unknown or conflicting identities keep generic icons. A database or messaging call's HTTP child is excluded from external dependency counts when it matches the same destination host and port within the same service and trace. Low-level Node.js TCP and DNS instrumentation is also excluded from external dependencies.

## Related pages

- [Environments](/docs/concepts/environments)
- [Service map](/docs/product/service-map)
- [Traces](/docs/product/traces)
- [Production best practices](/docs/guides/production-best-practices)
