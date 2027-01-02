---
title: Environments
seoTitle: Separate production and staging telemetry
description: Separate production, staging, and preview telemetry with deployment.environment.name.
updated: 2026-12-31
order: 3
previous: concepts/services
next: concepts/attributes
---

# Environments

Environments keep production alerts, latency baselines, and deployment comparisons separate from staging, preview, and local development traffic within the same Orvo app.

## OpenTelemetry attribute contract

At ingest and query time, Orvo reads **`deployment.environment.name`** first and falls back to the legacy **`deployment.environment`** resource attribute if `deployment.environment.name` is absent:

```sh
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=1.0.0"
```

Keep environment values short, lowercase, and consistent (for example `production`, `staging`, `preview`, `development`). Do not append environments onto `service.name`.

## How environments work across Orvo

| Surface | Filter / field | Behavior & edge cases |
| --- | --- | --- |
| [Logs](/docs/product/logs) | `environment` filter · **Meta → Environment** | Filters against `deployment.environment.name` (or fallback `deployment.environment`). |
| [Traces](/docs/product/traces) | `deployment.environment` filter · Span **Overview** | Filters span records matching that environment before grouping traces. |
| [Metrics](/docs/product/metrics) | Grouped in Dashboards / Scout / MCP | Empty environment strings are labeled `unknown environment` when grouping by environment. |
| [Alerts](/docs/product/alerts) | `deployment.environment` scope filter | **Only include** or **Exclude** up to `50` environments so staging errors do not page production. |
| [Deployments](/docs/product/deployments) | `environment` field | Must match OTel environment **exactly** (case-sensitive). If zero traces match that environment, deployment comparisons fall back to all environments for `service` and show a notice banner. |
| [Hosts](/docs/product/hosts) | Agent `deployment.environment` | Editing **Environment** on a host detail page updates Orvo's display metadata only—the running agent keeps its local `/etc/orvo-agent/config.yaml` value. |

## Next steps

- [Attributes](/docs/concepts/attributes): Organize resource, scope, and signal attributes.
- [Deployments](/docs/product/deployments): Correlate releases per service and environment.
- [Alerts](/docs/product/alerts): Scope threshold rules to `production` only.
- [Hosts](/docs/product/hosts): Configure host environments during Orvo Agent enrollment.
