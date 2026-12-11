---
title: Traces
description: Investigate requests and background jobs across services.
order: 3
previous: product/logs
next: product/metrics
---
# Traces

Traces show how one request or job moved through your system, which spans took time, and where the failure started.

![Cartlane checkout waterfall with the PostgreSQL connection wait selected under payments.confirm](/docs/screenshots/product/traces-checkout.png)

Start with a trace ID from a log, or narrow by time range, service, environment, status, and duration. In the waterfall, compare span timings and follow a failure to the first downstream span that reports it.

## Common workflows

### Find a slow request

Search traces for one service, then sort by duration descending. Open one of the slowest traces and inspect the span waterfall.

### Debug a failed request

Filter to `error` traces for one environment, then inspect the root span and the first downstream failure.

### Move from trace to logs

Once you know the failing span or service, jump back to [Logs](/docs/product/logs) for the exact messages around that time.

## Best practices

The waterfall uses technology logos when span attributes identify a database or messaging system, or an instrumentation scope identifies a supported framework. Framework logos appear at branch entries; nested lifecycle spans stay plain. Database calls retain their own logos, while HTTP children with a matching destination host and port stay plain. Runtime logos identify service entries when runtime metadata is available. Selecting a span shows its detected technology above the overview. Unknown technologies do not receive a guessed logo.

- Keep span names stable and readable.
- Make sure entry spans represent real user or job operations.
- Propagate trace context across service boundaries.
- Add useful span attributes instead of burying everything in messages.

## Related pages

- [Logs](/docs/product/logs)
- [Metrics](/docs/product/metrics)
- [Debug a slow request](/docs/guides/debug-a-slow-request)
