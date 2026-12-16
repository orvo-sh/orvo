# getMetricView definition-lookup benchmark

Local, non-CI harness (its own vitest config; not in the app include globs).
Starts a disposable ClickHouse via the integration-test testcontainers helper,
applies migrations, seeds fixed fixture rows (mirroring
`tests/integration/metrics/unified-metrics.test.ts`) plus a larger `bench` app
(345,600 rows per metric over 2 days), then calls
`MetricsService.getMetricsExplorer` with `metricName` for 26 scenarios.
Every `clickhouse.query` call is counted per request.

From `apps/app`:

    BENCH_LABEL=before pnpm exec vitest run --config bench/metric-view-lookups/vitest.config.ts
    # apply change
    BENCH_LABEL=after  pnpm exec vitest run --config bench/metric-view-lookups/vitest.config.ts
    node bench/metric-view-lookups/compare.mjs > bench/metric-view-lookups/results/comparison.md

`BENCH_WARMUP` (default 5) and `BENCH_SAMPLES` (default 30) are configurable.
The `after` run fails if any scenario's full response differs from
`results/before.outputs.json`. Only series/facet ordering from unordered
GROUP BY output is normalized before comparing.
