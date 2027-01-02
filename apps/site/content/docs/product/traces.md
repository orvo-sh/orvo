---
title: Traces
seoTitle: Search and inspect traces
description: How to find a trace in Orvo, with example filters for slow and failed requests, and how to read its waterfall.
updated: 2027-01-02
order: 3
previous: product/logs
next: product/service-map
---

# Traces

The **Traces** page under **Telemetry → Traces** lists distributed traces received in the selected time range. Filter traces by status, duration, service, dependency, or span attributes, then open any trace to inspect its span waterfall, technology icons, events, links, and attributes.

## Common searches

Open **Filter and search traces** and add these one condition at a time. Conditions are joined with `AND`. Replace the names and values with your own.

| To find | Filters |
| --- | --- |
| Failed requests through one service | `service.name = checkout-api`, `trace.status = error` |
| Requests slower than a second | `trace.duration ≥ 1s` |
| Every trace that hit one endpoint | `span.http.route = /v1/checkout` |
| Traces that called Stripe | `dependency.name = api.stripe.com` |
| A specific error message | `status.message contains timeout` |
| Traces with a suspicious number of calls | `trace.span_count > 200` |
| Requests handled by one release | `resource.service.version = v2.14.3` |

To see the slowest first, leave the filters as they are and sort by **Duration · Desc**. A very high span count often means a query running inside a loop.

## What data it needs

Orvo ingests spans over OTLP HTTP at `POST /v1/traces` (`application/x-protobuf` or `application/json`, optional `gzip`, up to 10 MiB per request, returning `200 OK`).

The Traces UI reads these OpenTelemetry fields:

- `service.name` resource attribute for the **Service(s)** column and `service.name` filter.
- `deployment.environment.name` resource attribute (falling back to `deployment.environment`) for `deployment.environment` filtering and span **Overview**.
- Span `Name` plus HTTP attributes (`http.request.method` or `http.method`, `http.route`, `url.path`/`http.target`/`http.path`, `url.full`/`http.url`) to derive normalized **Trace** display names (query strings stripped; UUIDs, hex IDs, and long numeric IDs collapsed to `/:id`).
- Span `Status.Code` (`0` Unset, `1` OK, `2` Error) and `Status.Message` for error highlighting, `trace.status`, and `status.message`.
- Span `Kind` (`0` Unspecified through `5` Consumer) and destination attributes (`peer.service`, `server.address`, `net.peer.name`, `http.host`, `url.full`/`http.url`, `db.system.name`/`db.system`, `messaging.system`) for `dependency.name` filtering and waterfall icons.
- `scope.name`, `process.runtime.name`, and `telemetry.sdk.language` for framework and runtime waterfall icons.

## The trace list

Each row groups all spans sharing a `trace_id`, selecting the earliest span with no parent (`parent_span_id` empty or all zeros) as the root.

The table displays a left status accent bar (red when any span in the trace has `status_code = Error`) followed by five columns: **Time** (adaptive local timezone), **Trace** (derived HTTP route/path or root span name, falling back to **Unnamed trace**), **Service(s)** (primary service plus `(+N)` when multiple services participated; hover to see all services; hidden below `1024px`), **Duration**, and **Spans**.

- **Time range:** Defaults to **Last 24 hours** (`last_24_hours`), with the same nine presets as Logs plus a custom **Start** and **End** range on desktop.
- **Sort:** Defaults to **Start time · Desc**. Sort by **Start time**, **Duration**, **Span count**, or **Trace name** in **Desc** or **Asc** order. Time-bucket divider headers appear when sorted by **Start time**.
- **Pagination:** Infinite scroll loads **250** traces per page (API maximum is 500 per request).
- **Live mode:** Toggle **Live mode** (`live=1`) to poll every **3 seconds**, or click **Refresh data**. **Live mode** is disabled when a custom date/time range is active.
- **Preserved state:** Time range, sort, filters, and live state persist in the URL. Clicking a trace row carries those query parameters forward so **Traces** in the detail header returns to your filtered list.

## Filter traces

Click **Filter and search traces** to add up to **50** `AND`-joined filter clauses (`attribute → operator → value`). Value suggestions load automatically for string and enum keys (10 per query; skipped for `contains`, `does not contain`, `duration`, and `number` inputs).

### Trace-level attributes (evaluated after grouping by `trace_id`)

| Attribute key | Operators | Notes |
| --- | --- | --- |
| `trace.id` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | 32-character hex OpenTelemetry trace ID. |
| `trace.name` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Matches the raw root span name. |
| `trace.status` | `=`, `≠`, `IN`, `NOT IN` | `error` (at least one span with `Error` status) or `ok`. |
| `trace.duration` | `=`, `≠`, `>`, `≥`, `<`, `≤` | Accepts `ns`, `us`/`µs`, `ms` (default when unit omitted), `s`, `m`, `h` (e.g., `250ms`, `1.5s`). |
| `trace.span_count` | `=`, `≠`, `>`, `≥`, `<`, `≤` | Total span count in the grouped trace. |

Adding a new lower bound (`>` / `≥`) or upper bound (`<` / `≤`) on `trace.duration` or `trace.span_count` replaces the previous bound on that side so you can adjust thresholds without clearing chips manually.

### Span-level attributes (evaluated on spans before grouping)

| Attribute key | Operators | Notes |
| --- | --- | --- |
| `service.name` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Resource `service.name`. |
| `dependency.name` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Derived destination hostname or system on `Client` / `Producer` spans. |
| `deployment.environment` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | `deployment.environment.name` (or fallback `deployment.environment`). |
| `scope.name` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Instrumentation scope name. |
| `scope.version` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Instrumentation scope version. |
| `status.message` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Span `Status.Message`. |
| `ingestion_key_id` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Ingestion key ID that sent the span. |
| `span.<key>` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Any key in `span_attributes` (`span.kind` is excluded from dynamic filtering). |
| `resource.<key>` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Any key in `resource_attributes`. |
| `scope.<key>` | `=`, `≠`, `contains`, `not contains`, `IN`, `NOT IN` | Any key in `scope_attributes`. |

:::info
Span-level filters narrow which spans enter the trace list grouping (so the row's **Duration** or **Spans** reflects matching spans), while dynamic `span.*`, `resource.*`, and `scope.*` filters require the attribute key to exist on the span. Opening a trace row always loads every span in that trace.
:::

## Inspect a trace

Opening a trace (by clicking a row, following a link from Logs or Scout, or visiting `/traces/<trace_id>` with either an OTLP 32-hex `trace_id` or internal `trc_...` ID) displays the **Span** waterfall with a 5-point duration ruler (`0` to total trace duration), expand/collapse toggles on parent spans, and red bars on error spans.

<figure>
  <img src="/docs/screenshots/product/traces-checkout.webp" alt="Cartlane checkout waterfall with the PostgreSQL connection wait span selected under payments.confirm" loading="lazy" />
  <figcaption>A checkout trace waterfall with a PostgreSQL span selected and its attributes open in the right drawer.</figcaption>
</figure>

### Technology icons

The waterfall displays icons for 60 supported databases, messaging systems, external HTTP APIs, frameworks, and runtimes, plus generic database and HTTP fallbacks:

- **Databases and messaging:** Derived from `db.system.name`, `db.system`, and `messaging.system`.
- **External APIs:** Derived on `Client` HTTP spans from `server.address`, `url.full`, `http.url`, `http.host`, and `net.peer.name`.
- **Frameworks and runtimes:** Framework icons appear at branch entries (not repeated on nested lifecycle spans); runtime icons (`process.runtime.name` or `telemetry.sdk.language`) appear at service boundaries. Low-level HTTP transport children matching a parent database or messaging call on the same host and port stay plain. Unknown technologies never receive a guessed icon.

### Span detail panel

Click any span row (or press `Enter` / `Space`) to open its detail panel on the right; the selected `?span=<span_id>` is saved in the URL for sharing. Click the span again or click the panel close button to dismiss it.

When applicable, the panel displays the detected technology badge at the top followed by up to six cards (empty cards are omitted):

- **Overview:** **Status** (`Unset`, `OK`, or `Error` with `status_message`), **Kind** (`Unspecified`, `Internal`, `Server`, `Client`, `Producer`, `Consumer`), **Duration**, **Start**, **End**, **Trace ID**, **Parent**, **Service**, **Environment**, and **Scope**.
- **Span attributes**, **Resource attributes**, and **Scope attributes:** Key-value pairs; JSON values render a truncated preview with a syntax-highlighted hover card.
- **Events** and **Links:** Pretty-printed JSON arrays when the span carries recorded events or span links.

## Cross-surface navigation

- **Entering Traces pre-filtered:** Jump in from a [Log's](/docs/product/logs) **Trace** link, from a [Service map](/docs/product/service-map) node via **View traces** (carries time range + `service.name` or `dependency.name`), from a [Deployment](/docs/product/deployments) detail page (**Traces** or **Error traces**), or from an [Incident](/docs/product/incidents) detail page (**Traces**).
- **Moving from a trace to Logs:** There is currently no one-click **View logs** button on the trace detail page—copy the **Trace ID** from the span **Overview** card and filter [Logs](/docs/product/logs) with `trace.id = <id>`.

## Query traces from an assistant

- **Scout:** Every trace detail page shows the sparkle button (**Open Scout**) in the header, passing `traceId` and the root span name to [Scout](/docs/product/scout). (The Traces list page does not have a header Scout button; press `F` for natural-language **Find** or ask Scout from **Home**.)
- **Scout & MCP tools:** Both [Scout](/docs/product/scout) and the read-only [MCP server](/docs/integrations/mcp) expose:
  - `search_traces`: filter by `time`, `search`, `services`, `environments`, `scopes`, `statusCodes`, `statuses` (`ok` / `error`), `operations`, `traceIds`, `conditions`, `minDurationNs`, `maxDurationNs`, `sortBy`, `sortOrder`, `cursor`, and `limit` (1–25, default 20).
  - `get_trace`: load up to 50 prioritized root, error, and slow spans for a trace ID.

## Troubleshooting

- **"No traces to display."** No spans match the selected window and filters. Widen the time range, clear filter chips, or verify spans are exporting to `POST /v1/traces`.
- **"No spans found for this trace."** The trace has expired past [Retention](/docs/concepts/retention), the ID is invalid, or spans have not finished flushing.
- **Trace shows "Unnamed trace".** The root span arrived with an empty span name and no HTTP route or path attributes.
- **List duration or span count differs from the waterfall.** A span-level filter (such as `service.name` or `span.<key>`) narrowed the list aggregation, whereas opening the trace loads every span in that `trace_id`.
- **Child services are missing from a trace.** Ensure W3C `traceparent` headers are propagated across HTTP, queue, or RPC boundaries so downstream spans share the same `trace_id` and link to `parent_span_id`.

## Next steps

- [Service map](/docs/product/service-map): Explore dependencies and jump into per-service traces.
- [Logs](/docs/product/logs): Search log messages by `trace.id` or jump from logs into traces.
- [Metrics](/docs/product/metrics): Track `$request.duration` and `$request.error_rate` derived from traces.
- [Debug a slow request](/docs/guides/debug-a-slow-request): Step-by-step latency diagnosis with waterfalls and logs.
