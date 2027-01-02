---
title: Service map
seoTitle: Read the service map
description: How to read the Orvo service map, work out which service is causing a problem, and open the traces behind it.
updated: 2027-01-02
order: 4
previous: product/traces
next: product/metrics
---

# Service map

The **Service map** page builds a live dependency graph from your OpenTelemetry traces so you can see how services call each other, which databases, queues, and external APIs they depend on, and where errors or latency are concentrating.

<figure>
  <img src="/docs/screenshots/product/service-map.webp" alt="Cartlane service map showing instrumented services, databases, Kafka, Stripe, and Resend dependencies with elevated errors on payments-service" loading="lazy" />
  <figcaption>The Service map showing instrumented services alongside external databases, queues, and third-party APIs.</figcaption>
</figure>

## Find the cause of a problem

When several services look unhealthy at once, work from left to right. Errors and latency usually travel back to whoever made the call, so the cause is often the last red node on the path.

| What you see | What to check |
| --- | --- |
| A service is red and everything it calls is healthy | The problem is probably inside that service. Click **View traces** and look for its own failing span. |
| A service and something it calls are both red | Start with the one being called. |
| A database or API is red for one caller but not the others | Click it and compare the callers under **Upstream**. The caller's own connection pool, query, or credentials are more likely than an outage. |
| Nothing is red, but p95 latency is high along a path | Follow the highest p95 downstream, then open its traces and sort by **Duration**. |
| A connection you didn't expect | Click the service and check **Downstream**. |

Change the time range to an hour before the problem started and compare. That tells you whether a high number is new or normal for that service.

## What data it needs

Service map reads spans ingested at `POST /v1/traces` (`kind` and parent-child relationships) in the selected time range:

- **Instrumented services:** Built from `service.name` and cross-service `parent_span_id` links. Each node displays its span count, error rate (highlighted in red at `1%` or above), and p95 latency.
- **External dependencies:** Outgoing `Client` (`kind = 3`) and `Producer` (`kind = 4`) spans without an instrumented downstream receiver appear as **External** nodes categorized as databases, messaging systems, or external APIs. Orvo derives destination names in precedence order from `peer.service`, `server.address`, `net.peer.name`, `http.host`, the hostname of `url.full` or `http.url` (paths, query strings, and credentials are never included), `db.system.name`, `db.system`, and `messaging.system`.
- **Queues on the path:** A `Producer` span with `messaging.system` always counts toward its queue node, even when a traced service consumed the message. When the consumer's `Consumer` (`kind = 5`) span is the child of that `Producer` span (W3C trace context propagated in the message headers), the map draws publisher → queue → consumer: the first edge carries the publisher's calls and errors, the second the consumer's processing outcome. Hiding external dependencies collapses this into a direct publisher → consumer edge. `get_service_graph` returns that direct edge too, with `via` set to the queue node's ID.
- **Destination identity:** Single-label hosts such as `postgres` and `localhost` are supported. When endpoint metadata is absent, the database or messaging system name is used as a fallback. Addresses reflect the endpoint reported by the caller, which may be a local proxy; Orvo does not infer a remote database address from loopback IPs. Older spans without endpoints cannot identify separate instances of the same database system.
- **Technology logos:** Instrumented services show runtime logos (`process.runtime.name` / `telemetry.sdk.language`) and external dependencies show database, queue, or API logos when metadata identifies them consistently; unknown or mixed technologies keep a generic icon.

## How the map is built

Open **Service map** in the top-level sidebar to inspect observed connections:

- **Measured from the caller:** External dependency call counts, error rates, and p95 latencies reflect what calling services observed rather than the remote system's internal health.
- **Transport deduplication:** Low-level Node.js TCP/DNS spans and HTTP child spans matching an already-captured database or messaging destination on the same host and port are excluded so dependencies are not double-counted.

## Inspect a service and jump to traces

Click any node—or click **Find service** (the search icon in the page header)—to open the right-hand inspector and highlight that node's direct upstream and downstream connections while dimming unrelated paths.

<figure>
  <img src="/docs/screenshots/product/service-map-inspector.webp" alt="Service inspector open on payments-service showing latency, error rate, upstream and downstream connections, and View traces" loading="lazy" />
  <figcaption>The service inspector displaying p95 latency, error rate, upstream and downstream traffic, and the View traces button.</figcaption>
</figure>

In the inspector you can:

- Review total spans or calls, p95 latency, error count, and error rate for the selected time window.
- Walk the graph by clicking any **Upstream** or **Downstream** dependency, sorted by call volume.
- Click **View traces** to open [Traces](/docs/product/traces) pre-filtered to that service (`service.name`) or external dependency (`dependency.name`) over the exact same time window.

## Navigate and filter the map

- **Time range:** Choose `30m`, `1h`, `4h`, `24h`, or `7d` presets, or set a custom date/time range from the header picker.
- **Canvas controls:** Drag to pan, scroll or pinch to zoom, and use the bottom-right controls to zoom in, zoom out, or fit the graph to the viewport. When the map is focused, use arrow keys to pan, `+`/`-` to zoom, `0` to fit, `Tab` and `Enter` to inspect a node, and `Escape` to close the inspector.
- **Display options:** Open the overflow menu (`⋯`) to toggle **Show external dependencies** on or off or click **Refresh data**.
- **Graph limits:** Each query renders up to **50** instrumented services, **50** external dependencies, and **100** connections ordered by traffic volume. A truncation notice appears when limits are reached.

## Query the service map from an assistant

The Service map page does not have a header **Open Scout** button—ask [Scout](/docs/product/scout) from **Home** instead. Both **Scout** and the [MCP server](/docs/integrations/mcp) expose `get_service_graph`, which returns up to 50 nodes and 100 edges for a given `time` window.

## Troubleshooting

- **Missing edges between services.** Verify W3C trace context (`traceparent`) is propagated across network calls and check whether aggressive upstream trace sampling is dropping child spans.
- **A queue appears, but not the service that reads from it.** The consumer must start its `Consumer` span from the trace context extracted from the message headers. Batch consumers that only link to producer spans (span links rather than a parent) are not connected to the queue yet.
- **External dependencies are missing.** Open `⋯` in the header and confirm **Show external dependencies** is enabled, and verify outgoing calls produce `Client` or `Producer` spans.
- **Truncation notice on the graph.** The selected window exceeded 50 services, 50 external dependencies, or 100 edges. Narrow the time range to focus on active traffic.
- **Node shows a generic icon.** Either the technology is not in Orvo's icon set or multiple runtimes/destinations reported under the same node name.

## Next steps

- [Traces](/docs/product/traces): Inspect individual span waterfalls for any service or dependency.
- [Services](/docs/concepts/services): Understand how `service.name` and scopes organize telemetry.
- [Metrics](/docs/product/metrics): Compare p95 latency and error rates across services.
- [Debug a slow request](/docs/guides/debug-a-slow-request): Trace a slow call from service graph to bottleneck span.
