---
title: MCP
seoTitle: MCP server for AI coding agents
description: Connect external AI coding assistants to Orvo's read-only OAuth MCP server and its 22 telemetry tools.
updated: 2027-01-02
order: 5
previous: integrations/github
next: reference/api
---

# MCP

Orvo's Model Context Protocol (**MCP**) server lets external AI assistants (such as Claude Code, Cursor, or Codex) query your organization's logs, traces, service map, metrics, incidents, deployments, hosts, dashboards, alert rules, and heartbeat monitors over Streamable HTTP.

## Endpoint and authentication

| Setting | Value |
| --- | --- |
| **Orvo Cloud URL** | `https://app.orvo.sh/api/mcp` |
| **Self-hosted URL** | `https://YOUR_ORVO_ORIGIN/api/mcp` |
| **Transport** | Stateless Streamable HTTP (`POST /api/mcp`) |
| **Auth** | OAuth 2.1 Bearer JWT with required scope `mcp:read` |
| **Discovery metadata** | `/api/mcp/.well-known/oauth-protected-resource` |

When you authorize an MCP client, the OAuth grant binds to **one Orvo organization**, and Orvo re-verifies your organization membership on every request. Manage or revoke connected MCP clients anytime under **Settings → Integrations → MCP**.

All 22 MCP tools are **read-only** (`readOnlyHint: true`). Any serialized tool response exceeding **`80,000` characters** returns an error (`"The result is too large. Use narrower filters or a smaller limit."`) rather than partial data.

## Available MCP tools (22)

Every app-scoped tool accepts an optional `appId` parameter (`appId` may be omitted only when the authorized organization contains a single app). Time-windowed tools default to `last_hour`, except `list_deployments`, which defaults to `last_24_hours`.

| Tool | What it returns | Key parameters & limits |
| --- | --- | --- |
| `list_apps` | Lists all apps (`id`, `name`, `createdAt`) in the authorized org | *(none)* |
| `get_app_overview` | Log/trace/metric totals, up to `10` open incidents, heartbeat counts + up to `10` needing attention, and alert rule counts | `appId?`, `time?` |
| `search_logs` | Searches logs by time, filters, sort, and cursor | `appId?`, `time?`, `activeFilters?` (max `50`), `sortBy?`, `sortOrder?`, `limit?` (`1–25`, default `20`), `cursor?` |
| `get_log` | Loads one log record with log, resource, and scope attributes | `appId?`, `id` (required) |
| `search_traces` | Searches traces by service, environment, status, duration, attributes, and sort | `appId?`, `time?`, `search?`, `services?`, `environments?`, `statuses?` (`ok`/`error`), `minDurationNs?`, `maxDurationNs?`, `conditions?`, `sortBy?`, `limit?` (`1–25`, default `20`), `cursor?` |
| `get_trace` | Loads one trace bounded to `50` prioritized root, error, and slow spans | `appId?`, `id` (required) |
| `get_service_graph` | Trace-derived dependency graph (`50` nodes, `100` edges max) | `appId?`, `time?` |
| `query_metrics` | Discovers up to `20` catalog metrics or queries up to `8` time series | `appId?`, `time?`, `metricName?`, `search?`, `aggregation?`, `groupBy?` (`none`/`metric`/`service`/`environment`), `services?`, `environments?`, `containers?`, `entityKinds?`, `bucketCount?` (`10–60`, default `30`) |
| `list_incidents` | Lists incidents filtered by status, source, or entity | `appId?`, `status?` (`all` default), `sourceType?`, `sourceId?`, `entityId?`, `limit?` (`1–25`, default `20`) |
| `get_incident` | Loads one incident with up to `50` events and `20` deliveries | `appId?`, `id` (required) |
| `list_heartbeat_monitors` | Lists heartbeat monitors and current health | `appId?`, `limit?` (`1–25`, default `20`) |
| `get_heartbeat_monitor` | Loads one heartbeat monitor and its schedule/destinations | `appId?`, `id` (required) |
| `get_heartbeat_check_in_history` | Latest `30` expected intervals (received, pending, grace, or missed) and latest `60` check-ins | `appId?`, `id` (required) |
| `list_alert_rules` | Lists alert rules, thresholds, destinations, and open incident counts | `appId?` |
| `get_alert_rule` | Loads one alert rule including scope filters and destinations | `appId?`, `id` (required) |
| `list_deployments` | Lists recent deployments with version, commit, author, and status | `appId?`, `time?` (`last_24_hours` default), `service?`, `environment?`, `status?` (`in_progress`/`success`/`failed`/`rolled_back`), `limit?` (`1–25`, default `10`) |
| `get_deployment_impact` | Loads one deployment, its related incidents, and before/after error rate, latency, and throughput | `appId?`, `id` (required), `window?` (`15m`/`30m`/`1h`/`6h`/`24h`, default `1h`) |
| `list_hosts` | Lists hosts with status (`reporting`, `offline`, or `waiting` if they never reported) and current CPU, memory, disk, and load | `appId?`, `limit?` (`1–25`, default `20`) |
| `get_host` | Loads one host with current usage, filesystems, and usage over time | `appId?`, `id` (required), `time?` (`1h`/`4h`/`24h`/`7d`, default `1h`) |
| `list_dashboards` | Lists saved dashboards and panel counts | `appId?` |
| `get_dashboard` | Loads one dashboard and its panel configurations | `appId?`, `id` (required) |
| `query_dashboard_panel` | Queries data for a panel from `get_dashboard` or one the agent writes, without saving anything | `appId?`, `panel` (required), `timeRange` (required), `time?`, `endAt?`, `fresh?`, `live?` |

## What MCP does not expose yet

Compared to built-in [Scout](/docs/product/scout), the external MCP server does **not** currently expose **Notification destinations** or any write/mutation tools (creating alerts, editing dashboards, resolving incidents). Use **Scout** inside Orvo or Slack for those workflows.

## Troubleshooting

- **`401 invalid_token`.** Re-authenticate your MCP client via OAuth, check **Settings → Integrations → MCP** to ensure the grant was not revoked, and confirm your user still belongs to the authorized organization.
- **`403 Forbidden` on browser-like clients.** `/api/mcp` rejects cross-origin `Origin` headers; connect from native/CLI MCP clients without spoofing browser origins.
- **`"The result is too large. Use narrower filters or a smaller limit."`** Narrow the `time` window, filter by `service` or `status`, or reduce `limit` / `bucketCount`.
- **Error requiring `appId`.** Your organization has multiple apps—call `list_apps` first and pass `appId` explicitly.

## Next steps

- [Scout](/docs/product/scout): Compare external read-only MCP with built-in Scout investigations and approvals.
- [API reference](/docs/reference/api): Review Orvo's OTLP HTTP, deployment, and heartbeat ingest endpoints.
- [Limits](/docs/reference/limits): Check MCP, Scout, and query payload caps.
