---
title: Attributes
seoTitle: 'OpenTelemetry attributes: storage and filtering'
description: How Orvo stores, displays, and filters OpenTelemetry resource, scope, and signal attributes.
updated: 2026-12-31
order: 4
previous: concepts/environments
next: concepts/retention
---

# Attributes

OpenTelemetry attaches key-value attributes at three levels—**resource**, **instrumentation scope**, and individual **signal** (log record, span, or metric point). Orvo indexes all three so you can filter, group, and inspect records without rewriting log messages.

## The three scopes and filter prefixes

| OTel level | What belongs here | Logs filter prefix | Traces filter prefix |
| --- | --- | --- | --- |
| **Resource** | Process-wide metadata (`service.name`, `deployment.environment.name`, `service.version`, `host.*`, `process.runtime.name`) | `resource.<key>` | `resource.<key>` |
| **Scope** | Instrumentation library name, version, and scope attributes | `scope.<key>` | `scope.<key>` |
| **Signal** | Per-event or per-span context (`http.route`, `db.system.name`, `order.id`, `error.code`) | `attribute.<key>` *(plus flattened JSON paths `attribute.<key>.<nested.path>`)* | `span.<key>` *(note: `span.kind` is excluded from dynamic map filtering)* |

:::info
Log-to-trace correlation in Orvo does **not** use custom attributes like `trace_id`—it uses OTLP's top-level `TraceId` and `SpanId` fields populated automatically when logs are written inside an active span. Filter Logs by top-level `trace.id` or `span.id`.
:::

## Storage, display, and query behavior

- **String map serialization:** At ingest, all OpenTelemetry `AnyValue` types (strings, numbers, booleans, arrays, key-value lists) are serialized into ClickHouse `Map(String, String)` columns.
- **Inline log chips & JSON flattening:** [Logs](/docs/product/logs) parses JSON object bodies and embedded `{...}` JSON snippets into flattened chips (up to `5` visible chips per row plus `+N` overflow) while hiding noisy SDK, process, OS, host, container, and Kubernetes resource keys from row chips (keeping them in the detail drawer).
- **Dynamic filter existence requirement:** Filters using `attribute.*`, `span.*`, `resource.*`, or `scope.*` require that key to exist on the record (`mapContains`). As a result, `not equals` on a dynamic attribute excludes records missing that key alongside records matching the excluded value.
- **Query limits:** [Logs](/docs/product/logs) and [Traces](/docs/product/traces) accept up to `50` filter conditions per query; [Alerts](/docs/product/alerts) accept up to `20` custom attribute filters per rule.
- **Metrics grouping:** The [Metrics](/docs/product/metrics) explorer always groups by `service.name`. Use [Custom dashboards](/docs/product/dashboards) (including **Metric state** for `attributes['state']`), [Scout](/docs/product/scout), or [MCP](/docs/integrations/mcp) to group or filter by environment, host, or container.

## Recommended attributes to emit

- **Release & HTTP context:** `service.version` (commit SHA), `http.request.method`, `http.response.status_code`, and low-cardinality `http.route` templates (never raw paths with IDs).
- **AI & GenAI telemetry:** `gen_ai.provider.name`, `gen_ai.request.model` / `gen_ai.response.model`, `gen_ai.usage.input_tokens`, and `gen_ai.usage.output_tokens` (powers the **AI & LLM monitoring** dashboard template).
- **Business context:** Consistent low- to medium-cardinality keys such as `payment.provider`, `queue.name`, `tenant.plan`, or `order.id`.
- **Keep secrets out:** Never emit passwords, API tokens, session cookies, credit card numbers, or raw PII in attributes or log bodies.

## Next steps

- [Logs](/docs/product/logs): Search `attribute.*`, `resource.*`, and flattened JSON fields.
- [Traces](/docs/product/traces): Filter `span.*` attributes and inspect span events.
- [OpenTelemetry overview](/docs/opentelemetry/overview): Standard HTTP and resource semantic conventions.
- [Production best practices](/docs/guides/production-best-practices): Keep cardinality, naming, and PII clean in production.
