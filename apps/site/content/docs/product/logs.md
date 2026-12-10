---
title: Logs
description: Search production logs with structured filters, live volume, and trace-linked detail.
order: 2
previous: product/overview
next: product/traces
---

# Logs

Start with a volume spike or an error from one service. Narrow the time range and filter on service, environment, or severity to isolate the relevant events.

![Cartlane log volume by severity, with checkout and payment failures in the event list](/docs/screenshots/product/logs-explore.png)

## Inspect an event and follow its trace

Open a record to inspect its log, resource, and scope attributes. If it carries trace context, follow the trace into [Traces](/docs/product/traces) to see where the request slowed down or failed.

![A selected payment timeout log with its trace ID and database pool attributes](/docs/screenshots/product/logs-record.png)

## Explore the rest of the signal

- [Traces](/docs/product/traces)
- [Metrics](/docs/product/metrics)
- [Find the root cause of an error](/docs/guides/find-the-root-cause-of-an-error)
