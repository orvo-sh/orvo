# Metric History Performance Optimization — Final Report

## 1. Summary of Changes

Three bounded, exact optimizations were reviewed, implemented, and verified with zero semantic changes to metric calculations or all-history definition validation:

1. **Exact lower bound for cumulative counter & histogram history** (`metric-query.ts`, `queryWithHistory`):
   - Instead of scanning and windowing all retained rows with `time < end`, a single ClickHouse statement with `enable_shared_storage_snapshot_in_query = 1` runs a near probe (`[start - 1h, end)`), a deep fallback only for series without a near predecessor (`continuing` series with `first_start < start`, and `restarted` series with `first_start >= start` matching `(key, start_time)`), and filters the windowed `metrics_raw` scan to keep every series' true predecessor.
   - Servers before ClickHouse 25.6 (detected via `system.settings` with zero error logs) fall back to the original full-history statement.
2. **All-history metric definition projection** (`20261216180000_add_metric_definitions_projection.sql` + `readMetricDefinition`):
   - Rewrote `readMetricDefinition` to `GROUP BY type, unit, monotonic LIMIT 2` (`rows.length === 1`), preserving exact all-history consistency validation while matching the aggregating projection `metrics_definitions` (`GROUP BY app_id, metric_name, metric_type, metric_unit, is_monotonic`, `any(description)`).
   - No `force_optimize_projection_name` is used, so unmaterialized or pre-migration parts fall back seamlessly to raw rows.
3. **Shared chart + summary aggregation in one statement** (`metric-query.ts` `queryMetricWithSummary` + `metric-view.ts`):
   - `getMetricView` previously called `queryMetric` twice in parallel (bucketed/grouped chart + single-bucket `groupBy: "none"` summary), doubling capability checks, probes, deep lookups, window scans, bytes read, and server CPU.
   - Cumulative counters (`increase`, `rate_per_sec`, `rate_per_min`), histograms (`avg`, `count`, `p50`/`p95`/`p99`), and simple gauges (`avg`, `min`, `max`, `count`) now compute both chart and summary in a single scan using `GROUP BY GROUPING SETS ((bucket_index, group_key), ())` (and `((bucket_index, group_key, bounds), (bounds))` for histogram percentiles), with `force_grouping_standard_compatibility = 1` explicitly pinned on every shared query (including the ClickHouse 25.3 fallback path).
   - Chart and summary now read from one consistent storage snapshot, and ClickHouse < 25.6 servers also cut full-history explorer scans in half.

Rejected candidates:
- **Narrow predecessor seeds (`UNION ALL` + `argMax`)**: only helps long-gap series (`gappy`, already down to 205.6 ms / 62 MB peak mem) at the cost of rewriting both counter and histogram `points` CTEs into 4-branch unions with extra steady-state overhead.
- **Predecessor index / materialized view**: would require high-cardinality per-series storage/write overhead and complex scope/attribute/TTL handling without commensurate benefit.

---

## 2. Correctness Audit & Independent Review Follow-Up

- **Hash collisions (`cityHash64`)**: `probe` and `deep` group by the full exact `series` tuple, then `deep` aggregates `GROUP BY key` with `min(previous)` and `groupUniqArray(service)`. Keys in `history_deep.2` are guaranteed unique for `transform(...)`, and any hash collision can only include extra series or lower a bound (retaining harmless earlier rows ignored by `lagInFrame`).
- **Late ingestion & shared snapshot**: Verified on ClickHouse 25.6+ and 26.10+/26.11 (`enable_shared_storage_snapshot_in_query = 1` keeps `probe`, `deep`, and `points` on one part snapshot). With `queryMetricWithSummary`, chart and summary also share that single snapshot.
- **Restarted & delta boundary ties**: `probe` breaks `(time, start_time)` ties conservatively with `tuple(time, start_time, aggregation_temporality = 'delta')` (`0` = cumulative < `1` = delta). Restarted series with an earlier same-`start_time` row retain all rows from `max(time)` of those rows onward, preserving intervening different-`start_time` resets.
- **Projection TTL, deletion, dedup, and mixed parts**:
  - `metrics_raw` uses `ENGINE = MergeTree` with insert-time block dedup (`non_replicated_deduplication_window = 10000`).
  - Verified exact raw-vs-projection parity across pre-merge expired rows (conflicts still rejected until physically expired), `MATERIALIZE TTL`, partial `ALTER TABLE DELETE`, full app deletion, sibling-app isolation (covered in `tests/integration/metrics/unified-metrics.test.ts`), and mixed materialized/unmaterialized parts (`m1` resolves, `m_conflict` in an unmaterialized part still rejects).
- **Independent review findings resolved before commit**:
  1. **Removed permissive automatic tie-normalization from `history.run.ts` and `compare.mjs`**: The independent review flagged that pooling bucket shapes across tied services could hide value or series-membership bugs if triggered. Restored strict exact canonical response comparison only (`JSON.stringify(baseline) === JSON.stringify(output)`). Verified offline that strict comparison matches `751/751` on `v6-shared-nocache` and immediately rejects a `+0.0001` mutation on a tied `hist.gappy` bucket. Pre-existing arbitrary top-8 point-count ties in `buildSeries()` (e.g. `svc-5..19` tied at 450 points in `hist.gappy 60m`) can occasionally require manual investigation rather than automatically accepting alternate series or value shapes.
  2. **Pinned `force_grouping_standard_compatibility = 1` on every shared `GROUPING SETS` query**: Prevents custom self-hosted ClickHouse profiles with `force_grouping_standard_compatibility = 0` from inverting `grouping(bucket_index)` markers (`0` = summary vs `1` = chart) on both the shared-snapshot fast path and the ClickHouse 25.3 fallback path, while keeping standalone `queryMetric` unchanged. Verified both on ClickHouse 25.3 (`=0` inverts `grouping(b)`, `=1` restores standard behavior) and in `unified-metrics.test.ts` via a client initialized with `force_grouping_standard_compatibility: 0`.
  3. **Added missing CI-gating integration coverage in `unified-metrics.test.ts`**: Added assertions for empty-window histogram `count` (`lastValue: null`, `series: []`, not `0`), `getMetricsExplorer` `current` (gauge) and `total` (counter) fallback paths, cross-bucket histogram bucket-boundary conflict via shared summary, and `force_grouping_standard_compatibility: 0` client override.

---

## 3. Hardened Benchmark Results

Environment: disposable ClickHouse `26.10.4.207` testcontainer, Node `v22.23.2`, `24,635,038` synthetic rows in `metrics_raw` (`152.23 MiB` compressed / `9.15 GiB` uncompressed across 31 parts).
Hardened methodology: moving warm windows (`+1.013s/sample`, 2 warmup + 7 warm samples, 3 cold samples with ClickHouse caches dropped), `BENCH_NO_CONDITION_CACHE=1` (`use_query_condition_cache=0`), strict exact canonical comparison only, per-request `system.query_log` totals (median request), and concurrency 8 × 3 rounds (24 requests) asserting **0 failures**.

**Baseline provenance**: `before-rerun`, `before-moving`, `before-fx`, and `before-253` were recorded on [baseline/metric-query.before.ts.txt](../baseline/metric-query.before.ts.txt) paired with `metric-view.ts` passing `resolvedDefinition` into `queryMetric` (1 definition lookup per explorer request, 4 queries total). Parent `HEAD` did not pass `resolvedDefinition` and executed 3 duplicate definition lookups per explorer request (6 queries total), so parent `HEAD` does not directly reproduce `before-rerun` or `before-moving` (the preserved baseline is strictly faster than parent `HEAD`).

### Per-Scenario Comparison (`before-moving` → `v5-nocache` → `v7-final-nocache`)

| Scenario | Queries (`b→v5→v7`) | Warm median ms (`b→v5→v7`) | Warm p95 ms (`v7`) | Cold median ms (`b→v5→v7`) | Read rows (`b→v5→v7`) | Read MB (`b→v5→v7`) | Peak query MB (`b→v5→v7`) | Sum mem MB (`b→v5→v7`) | Server CPU ms (`b→v5→v7`) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| counter rate_per_min by service 15m (14d) | 4→6→4 | 5878.2→101.3→**84.2** (69.8×) | 97.9 | 12731.7→94.6→**81.1** | 18.28M→67.1K→**36.6K** | 3648→17.2→**8.7** | 2027→8.4→**11.2** | 4052→37.3→**26.1** | 43053→178.1→**81.8** |
| counter rate_per_min by service 60m (14d) | 4→6→4 | 5505.9→114.4→**100.0** (55.1×) | 106.5 | 7877.2→108.1→**111.0** | 18.30M→149.0K→**85.8K** | 3648→35.6→**18.0** | 1770→12.9→**18.3** | 3542→46.2→**33.2** | 20089→198.5→**96.9** |
| counter rate_per_min by service 1440m (14d) | 4→6→4 | 3866.1→356.0→**222.0** (17.4×) | 238.1 | 3724.8→352.5→**267.6** | 18.71M→2.22M→**1.32M** | 3655→499.1→**253.4** | 2375→293.0→**291.4** | 4796→627.6→**335.6** | 53105→3661.1→**1115.8** |
| counter increase mid-history 60m (7d back) | 4→6→4 | 1927.0→111.6→**90.9** (21.2×) | 101.5 | 1670.9→105.4→**98.7** | 12.24M→220.9K→**128.9K** | 1929→45.5→**23.1** | 1485→21.6→**21.6** | 2943→63.8→**36.6** | 22711→224.9→**109.2** |
| alert-style queryMetric counter 5m | 2→3→3 | 2808.2→69.0→**72.8** (38.6×) | 77.4 | 2394.5→71.7→**71.7** | 12.18M→35.7K→**35.7K** | 1927→10.1→**10.1** | 2354→7.0→**7.0** | 2366→17.5→**17.5** | 20456→71.1→**75.6** |
| churn counter increase 60m (40 new series) | 4→6→4 | 1694.5→117.3→**118.2** (14.3×) | 127.6 | 1685.5→118.9→**114.4** | 9.12M→502.7K→**257.3K** | 1818→131.6→**65.9** | 1623→19.5→**19.6** | 3180→59.6→**34.4** | 23607→269.3→**139.8** |
| gappy counter increase 60m (5× 10d gap) | 4→6→4 | 1535.8→305.0→**205.6** (7.5×) | 226.5 | 1551.6→303.9→**211.9** | 9.31M→5.12M→**2.57M** | 1826→1141.5→**570.9** | 1530→65.6→**61.8** | 2994→148.1→**76.7** | 23393→3046.1→**935.9** |
| histogram p95 by service 60m (14d) | 4→6→4 | 1876.6→92.7→**87.8** (21.4×) | 91.7 | 1907.6→93.4→**80.2** | 9.29M→76.7K→**44.0K** | 2102→19.7→**10.0** | 2010→10.1→**14.5** | 3873→40.5→**29.3** | 28511→161.2→**85.4** |
| histogram avg 15m (14d) | 4→6→4 | 1829.7→76.0→**80.9** (22.6×) | 90.9 | 2086.1→76.5→**73.0** | 9.28M→35.7K→**19.4K** | 1963→9.6→**4.9** | 1804→8.0→**10.8** | 3583→36.6→**25.6** | 27005→132.0→**80.2** |
| high-cardinality counter 15m (6000 series) | 4→6→4 | 7916.5→131.6→**126.4** (62.6×) | 128.7 | 6378.4→151.1→**144.8** | 10.38M→242.4K→**128.7K** | 2089→62.9→**31.6** | 1747→12.9→**17.4** | 3488→46.4→**32.3** | 108695→246.7→**123.4** |
| control gauge avg by service 60m | 4→4→3 | 300.7→25.6→**21.9** (13.7×) | 23.0 | 378.4→22.9→**21.6** | 6.16M→67.4K→**45.0K** | 197→2.0→**1.2** | 13.2→4.7→**6.9** | 26.7→18.2→**16.0** | 1870→33.1→**22.8** |
| control counter total 60m | 4→4→4 | 298.5→43.3→**48.1** (6.2×) | 50.8 | 483.8→52.4→**47.5** | 6.16M→67.4K→**67.4K** | 220→13.1→**13.1** | 20.6→20.6→**20.6** | 44.7→38.8→**38.8** | 1566→61.5→**63.9** |

*(Against the calmer fixed-window `before-rerun` baseline, `v7-final-nocache` warm latency speedups are 8.9×–55.8× on cumulative scenarios and 3.4×–5.9× on controls; see `comparison.md`.)*

### Concurrency-8 Throughput (3 rounds × 8 concurrent moving-window requests, `use_query_condition_cache=0`)

`before-moving` hit ClickHouse `MEMORY_LIMIT_EXCEEDED` (15 GiB) errors during concurrency-8 execution of `counter rate_per_min by service 60m`; its recorded RPS (`0.23`) included failed requests and is therefore **invalid**. `v5-nocache` and `v7-final-nocache` ran with failure counting enabled and asserted `performanceFailures === 0`.

| Scenario | `before-moving` | `v5-nocache` (0 failures) | `v7-final-nocache` (0 failures) | `v7` vs `v5` |
| --- | --- | --- | --- | --- |
| counter rate_per_min by service 60m | **INVALID** (`MEMORY_LIMIT_EXCEEDED` 15 GiB failures) | 23.44 RPS, med 259.4 ms, p95 345.0 ms, CPU 335.4 ms | **42.83 RPS**, med 176.1 ms, p95 201.2 ms, CPU 171.7 ms | **+83% RPS**, -42% p95, -49% CPU |
| histogram p95 by service 60m | 0.54 RPS (med 10,477 ms, CPU 43,721 ms) | 28.50 RPS, med 202.1 ms, p95 295.1 ms, CPU 284.0 ms | **38.04 RPS**, med 174.9 ms, p95 213.5 ms, CPU 140.2 ms | **+33% RPS**, -28% p95, -51% CPU |
| control gauge avg by service 60m | 18.08 RPS (med 425 ms) | 125.64 RPS, med 56.9 ms, p95 63.7 ms, CPU 57.2 ms | **147.81 RPS**, med 50.1 ms, p95 57.0 ms, CPU 42.7 ms | **+18% RPS**, -11% p95, -25% CPU |
| alert-style queryMetric counter 5m | 0.52 RPS (med 15,235 ms, CPU 33,391 ms) | 67.52 RPS, med 116.3 ms, p95 119.5 ms, CPU 119.7 ms | **64.15 RPS**, med 117.1 ms, p95 123.1 ms, CPU 120.9 ms | Unchanged (single `queryMetric`, within noise) |

`performanceFailures: 0` across all warm, cold, and concurrent runs in both `v5-nocache` and `v7-final-nocache`.

---

## 4. Synthetic Projection Migration Overhead (`metrics_definitions`)

Measured on a **synthetic** dataset in disposable `orvo-agent-ch` (ClickHouse `26.11.13.2`, `12,049,004` synthetic rows in `metrics_raw` across 15 parts; raw table `126.75 MiB` compressed / `2.98 GiB` uncompressed; pre-existing projections `metrics_by_app_time` `105.63 MiB`, `metrics_by_host` `125.69 MiB`). Production backfill duration and storage will scale with real partition count, row count, and distinct `(app_id, metric_name, metric_type, metric_unit, is_monotonic)` cardinality:

- **Storage footprint**: `4.78 KiB` compressed (`3.20 KiB` uncompressed, 32 projection rows across 15 parts) — **0.004%** of `metrics_raw`.
- **Backfill (`ALTER TABLE metrics_raw MATERIALIZE PROJECTION metrics_definitions SETTINGS mutations_sync = 1`)**: **0.82 s** wall clock over 12.05M synthetic rows. (The migration omits `mutations_sync = 1`, matching `20261003120000_add_query_projections.sql`, so production migration returns immediately while parts backfill in the background without breaking reads.)
- **Write (INSERT) overhead**: Interleaved 5 × 200,000-row inserts (`1M` synthetic rows per table, both tables retaining existing `metrics_by_app_time` and `metrics_by_host` projections):
  - Without `metrics_definitions`: median **321 ms** (avg 314.2 ms), median CPU **321.3 ms**, median memory **223.0 MB**.
  - With `metrics_definitions`: median **317 ms** (avg 317.4 ms), median CPU **316.6 ms**, median memory **238.6 MB**.
  - Overhead is within ~1% measurement noise (~+3 ms avg, ~+15 MB insert buffer) while cutting definition lookup reads from ~6.09M rows / 207 MB / 100–240 ms down to **100 rows / 10.8 KB / 3–5 ms**.

---

## 5. ClickHouse Compatibility

- **ClickHouse 26.10.4.207 & 26.11.13.2**: Full fast path (`enable_shared_storage_snapshot_in_query = 1`, `GROUPING SETS` with `force_grouping_standard_compatibility = 1`, `metrics_definitions` projection). Strict `751/751` exact matches, `0` errors.
- **ClickHouse 25.3.14.14**:
  - `system.settings` capability check cleanly selects the full-history fallback for `queryWithHistory` (`0` `UNKNOWN_SETTING` exceptions).
  - Verified `GROUPING SETS` (with `force_grouping_standard_compatibility = 1` overriding `= 0`), non-empty/empty/constant `group_key`/histogram `bounds`, and `metrics_definitions` projection (`read_rows = 1` on 200,000 rows) all work natively on 25.3.
  - Full 25.3 fixture check (`v7-253` vs `before-253`): **738/738 strict exact**, `0` mismatched, `0` unstable.

---

## 6. Verification Commands & Results

- `pnpm --filter app exec vitest run tests/integration/metrics/unified-metrics.test.ts tests/integration/agent/host-metrics.test.ts tests/integration/alerts/alert-rule-draft.test.ts tests/integration/dashboard/dashboard.test.ts tests/integration/dashboard/panel-data.test.ts tests/integration/deployments/deployments.test.ts tests/unit/metrics/simple-metric-labels.test.ts` → **7 files, 35/35 passed** (12.2s).
- `BENCH_LABEL=v7-final-nocache BENCH_COMPARE=before-rerun BENCH_COMPARE_FIXTURES=before-fx BENCH_NO_CONDITION_CACHE=1 pnpm exec vitest run --config bench/metric-history/vitest.config.ts bench/metric-history/history.run.ts` (from `apps/app`) → **751/751 strict exact**, `0` unstable, `0` mismatched, `0` performance failures.
- `BENCH_LABEL=v7-253 BENCH_IMAGE=clickhouse/clickhouse-server:25.3 BENCH_FIXTURES_ONLY=1 BENCH_SKIP_PERF=1 BENCH_COMPARE=before-253 pnpm exec vitest run --config bench/metric-history/vitest.config.ts bench/metric-history/history.run.ts` (from `apps/app`) → **738/738 strict exact**, `0` unstable, `0` mismatched.
- `pnpm --filter app exec eslint src/lib/server/services/metrics/metric-query.ts src/lib/server/services/metrics/metric-view.ts tests/integration/metrics/unified-metrics.test.ts` → **clean (0 errors/warnings)**.
- `pnpm exec prettier --check apps/app/src/lib/server/services/metrics/metric-query.ts apps/app/src/lib/server/services/metrics/metric-view.ts apps/app/tests/integration/metrics/unified-metrics.test.ts` → **clean**.
- `pnpm --filter app check` → **0 errors in app files** (only 2 pre-existing unrelated errors in `packages/db/src/index.ts`).

---

## 7. Known Limits

- **Scope of speedups**: Gains are measured on cumulative counter/histogram history queries, alert-style metric queries, and metric definition lookups over 14-day synthetic history (7.5×–69.8× latency, 45×–880× CPU, ~100×–300× peak memory reduction on short windows). This does **not** prove a 100× speedup across the entire Orvo application (non-metric endpoints, traces, logs, and UI rendering were not changed).
- **Long-gap series (`gappy`)**: When a series has no point in `[start - 1h, start)`, `deep` still scans `time < start - 1h` for the affected service(s), and `points` reads from the oldest needed bound (`gappy`: 2.57M rows, 205.6 ms, 62 MB peak memory — still 7.5× faster and 25× less peak memory than baseline).
- **ClickHouse < 25.6**: Servers without `enable_shared_storage_snapshot_in_query` (e.g., 25.3) run the original full-history window query, though they still benefit from the `metrics_definitions` projection and the 2× scan reduction from shared chart+summary `GROUPING SETS`.
- **Unchanged non-cumulative branches**: `current`/`total` (which aggregate `argMax` across the full window rather than per bucket) and trace-derived `$request.*` metrics continue to run chart and summary queries separately.
- **Per-query capability probe**: `queryWithHistory` runs a lightweight `system.settings` lookup per cumulative query (~1–2 ms locally); if remote ClickHouse RTT becomes noticeable, caching a `WeakMap<ClickHouse, Promise<boolean>>` is a clean follow-up.

---

## 8. Exact Changed Files & Committed Benchmark Artifacts

Production, test, and migration files owned by this optimization (all unrelated concurrent UI/auth/error edits and `apps/app/.gitignore`'s `/bench` entry remain untouched):

- `apps/app/src/lib/server/services/metrics/metric-query.ts`
- `apps/app/src/lib/server/services/metrics/metric-view.ts`
- `apps/app/tests/integration/metrics/unified-metrics.test.ts`
- `packages/clickhouse/migrations/20261216180000_add_metric_definitions_projection.sql`

Selected benchmark harness, baseline snapshot, and report/result artifacts under `apps/app/bench/metric-history/` are being **explicitly force-committed** despite the `/bench` `.gitignore` entry so verification and report evidence remain reproducible in git (generated `.svelte-kit/`, `node_modules/`, and superseded/intermediate runs such as `before.*`, `v2*`, `v3*`, `v4*`, `v5-projection*`, `v6*`, and `mutant-*` are excluded):

- Harness & baseline source fixture:
  - `apps/app/bench/metric-history/README.md`
  - `apps/app/bench/metric-history/vitest.config.ts`
  - `apps/app/bench/metric-history/history.run.ts`
  - `apps/app/bench/metric-history/definition.run.ts`
  - `apps/app/bench/metric-history/compare.mjs`
  - `apps/app/bench/metric-history/baseline/metric-query.before.ts.txt`
- Referenced baseline & final result snapshots / reports:
  - `apps/app/bench/metric-history/results/final-report.md`
  - `apps/app/bench/metric-history/results/comparison.md`
  - `apps/app/bench/metric-history/results/before-rerun.json`
  - `apps/app/bench/metric-history/results/before-rerun.outputs.json`
  - `apps/app/bench/metric-history/results/before-fx.outputs.json`
  - `apps/app/bench/metric-history/results/before-moving.json`
  - `apps/app/bench/metric-history/results/before-253.outputs.json`
  - `apps/app/bench/metric-history/results/definition.json`
  - `apps/app/bench/metric-history/results/v5-nocache.json`
  - `apps/app/bench/metric-history/results/v7-final-nocache.json`
  - `apps/app/bench/metric-history/results/v7-final-nocache.outputs.json`
  - `apps/app/bench/metric-history/results/v7-final-nocache.output-comparison.json`
  - `apps/app/bench/metric-history/results/v7-253.json`
  - `apps/app/bench/metric-history/results/v7-253.output-comparison.json`
