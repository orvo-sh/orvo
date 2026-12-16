# Metric history benchmark

Local, non-CI harness (own vitest config; not in the app include globs) for
cumulative counter, histogram, and definition-lookup queries in
`src/lib/server/services/metrics/metric-query.ts` and `metric-view.ts` over
long retained history. Uses a disposable testcontainers ClickHouse only.

- `history.run.ts` seeds small adversarial fixtures (apps `adv`, `adv-other`)
  and 24.6M rows of 14-day synthetic history (app `hist`), then:
  - compares full canonicalized responses of 751 scenarios **strictly**
    (`JSON.stringify(baseline) === JSON.stringify(output)`) against preserved
    baseline outputs (`queryMetric` rows and `MetricsService.getMetricsExplorer`
    responses), each run twice for stability. Only unordered `GROUP BY` output
    ordering is canonicalized. Note: `buildSeries()` in `shared.ts` slices top
    8 series by `pointCounts` without a secondary name tie-breaker, so an
    arbitrary top-8 tie among equal-count services (for example `svc-5..19` in
    `hist.gappy 60m`) can occasionally flag a mismatch that requires manual
    investigation rather than being automatically accepted;
  - measures 12 scenarios at the service entry point: moving warm windows
    (`+1.013s` per sample by default so ClickHouse's query condition cache
    cannot replay identical filters), cold samples (ClickHouse mark,
    uncompressed, query-condition, primary-index, query, and page caches
    dropped; OS page cache stays warm), concurrency-8 throughput (`3` rounds ×
    `8` concurrent moving-window requests), per-request `system.query_log`
    totals (read rows/bytes, peak/sum query memory, server CPU ms), and a
    per-query breakdown;
  - counts request failures across warm, cold, and concurrent runs and asserts
    `performanceFailures === 0`.
- `definition.run.ts` compares definition-lookup SQL variants for identical
  results and cost.
- `baseline/metric-query.before.ts.txt` preserves the exact pre-optimization
  `metric-query.ts` source used to record the `before-*` baselines. **Note:**
  that baseline already included single-request `readMetricDefinition` reuse
  (`resolvedDefinition` passed from `metric-view.ts`, so explorer requests ran
  1 definition lookup instead of parent `HEAD`'s 3 duplicate lookups). Parent
  `HEAD` therefore does not directly reproduce `before-rerun` or
  `before-moving`.

## Verification commands

From `apps/app`:

    # Full hardened verification (751 strict exact scenarios + perf + concurrency 8, condition cache disabled)
    # against preserved before-rerun (history) + before-fx (fixtures) outputs:
    BENCH_LABEL=verify BENCH_COMPARE=before-rerun BENCH_COMPARE_FIXTURES=before-fx BENCH_NO_CONDITION_CACHE=1 \
      pnpm exec vitest run --config bench/metric-history/vitest.config.ts bench/metric-history/history.run.ts

    # ClickHouse 25.3 compatibility verification (738 fixture scenarios on fallback path):
    BENCH_LABEL=verify-253 BENCH_IMAGE=clickhouse/clickhouse-server:25.3 BENCH_FIXTURES_ONLY=1 BENCH_SKIP_PERF=1 BENCH_COMPARE=before-253 \
      pnpm exec vitest run --config bench/metric-history/vitest.config.ts bench/metric-history/history.run.ts

    # Regenerate summary table against before-rerun + before-fx:
    node bench/metric-history/compare.mjs before-rerun v7-final-nocache before-fx > bench/metric-history/results/comparison.md

Options:
- `BENCH_NO_CONDITION_CACHE=1` — sets `use_query_condition_cache=0` on every query.
- `BENCH_FIXED_WARM=1` — disable moving warm windows (repeat identical window).
- `BENCH_CONCURRENCY` (default `8`), `BENCH_CONCURRENCY_ROUNDS` (default `3`).
- `BENCH_WARMUP` (default `2`), `BENCH_SAMPLES` (default `7`), `BENCH_COLD` (default `3`).
- `BENCH_SKIP_PERF=1` (correctness only), `BENCH_SKIP_CHECK=1` (perf only), `BENCH_FIXTURES_ONLY=1` (skip 14-day history), `BENCH_ONLY=<substring>`, `BENCH_DEBUG=<substring>`, `BENCH_IMAGE=<docker image>`.

## Preserved results & report (`results/`)

- `final-report.md` — full grounded report (correctness audit, independent review follow-up, hardened before/after timings/scans/memory/CPU/throughput, synthetic projection overhead, 25.3 compatibility, known limits).
- `comparison.md` — generated summary table (`before-rerun` vs `v7-final-nocache`).
- `before-rerun.json`, `before-rerun.outputs.json` — baseline (`baseline/metric-query.before.ts.txt` + single-lookup `metric-view.ts`) full run (fixed warm windows + 751 outputs).
- `before-fx.outputs.json` — baseline fixtures-only outputs (`738` scenarios including `g2`, `g3`, `hx2`).
- `before-moving.json` — baseline perf-only run with moving warm windows and concurrency 8 (note: `counter rate_per_min by service 60m` hit ClickHouse `MEMORY_LIMIT_EXCEEDED` at 15 GiB during concurrency 8, so its baseline RPS is invalid).
- `before-253.outputs.json` — baseline fixtures on ClickHouse `25.3`.
- `v5-nocache.json` — bounded history + `metrics_definitions` projection (`BENCH_NO_CONDITION_CACHE=1`, moving windows, before shared chart+summary).
- `v7-final-nocache.json`, `v7-final-nocache.outputs.json`, `v7-final-nocache.output-comparison.json` — final code (+ shared chart+summary `GROUPING SETS` with `force_grouping_standard_compatibility=1` pinned), `BENCH_NO_CONDITION_CACHE=1`, moving windows, strict `751/751` exact, `0` failures.
- `v7-253.json`, `v7-253.output-comparison.json` — final code on ClickHouse `25.3`, strict `738/738` exact, `0` errors.
- `definition.json` — definition-lookup SQL micro-benchmark.
