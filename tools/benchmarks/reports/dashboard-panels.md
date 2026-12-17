# Dashboard panel queries and metrics live refresh — Curated Report

Evidence for the single-scan `getPanelData` query and the metrics live-refresh
scheduler. Raw runs live in gitignored `tools/benchmarks/runs/dashboard-panels/`.
`before` ran the panel query from base commit `4a835e6`; `gs-full` ran the
candidate. Both used the same suite, data, and settings on the same machine
(Intel Core Ultra 9 275HX, 24 threads).

## Reproduce

```bash
# Baseline: run with apps/app/src/lib/server/services/dashboard/methods/get-panel-data.ts at the base commit
pnpm bench:run dashboard-panels --profile full --label before
# Candidate, strict bit-exact comparison of all 52 responses
pnpm bench:run dashboard-panels --profile full --label gs-full --compare before
pnpm bench:compare dashboard-panels before gs-full
# ClickHouse 25.3 (baseline then candidate, smoke profile)
pnpm bench:run dashboard-panels --profile smoke --label before-253-smoke --image clickhouse/clickhouse-server:25.3
pnpm bench:run dashboard-panels --profile smoke --label gs-253-smoke --image clickhouse/clickhouse-server:25.3 --compare before-253-smoke
```

## What changed

A time-series panel used to run three ClickHouse queries over the same rows:
per-bucket values for every series (`LIMIT 48000`), the top 8 series, and an
ungrouped coverage total. Stat, table, bar, donut, and gauge panels ran the last
two. Now one `GROUP BY GROUPING SETS ((bucket, name), (name), ())` query
evaluates the panel's own aggregate expression over the raw rows at each level.
It returns the total row plus the top 8 series with their bucket arrays.
Counter rates use the same structure over per-stream rates. Stat panels still
run one extra query for the previous window, now filtered to the top series
before the rate window functions.

The query keeps the existing aggregate expressions. It doesn't merge partial
states (`avgMerge`, `sumMap`, and so on), so it can't drift from
`resolveAggregationExpression`. An earlier merged-state candidate in this
branch produced Float64 differences of up to 1.27e-14 relative in four
scenarios. It was replaced for that reason.

## Correctness

The comparison is **strict bit-exact** on full responses. The suite records
relative-difference diagnostics for each mismatch, but they never make a
mismatch pass.

| Run                                          | ClickHouse  | Scenarios | Bit-exact | Differ | Structural diffs |
| -------------------------------------------- | ----------- | --------- | --------- | ------ | ---------------- |
| fixtures (`gs-fx2`)                          | 26.10.4.207 | 38        | 38        | 0      | 0                |
| fixtures (`gs-fx2-253`)                      | 25.3.14.14  | 38        | 38        | 0      | 0                |
| full (`gs-full` vs `before`)                 | 26.10.4.207 | 52        | 49        | 3      | 0                |
| smoke (`gs-253-smoke` vs `before-253-smoke`) | 25.3.14.14  | 52        | 49        | 3      | 0                |

The 3 differing scenarios are all `rate_per_sec` panels on the benchmark data:

| Scenario                                                            | 26.10 values differing | 25.3 values differing | Max relative diff |
| ------------------------------------------------------------------- | ---------------------- | --------------------- | ----------------- |
| metrics ts rate_per_sec cumulative by host (80 hosts / 240 streams) | 60 bucket sums + total | total                 | 2.80e-16          |
| metrics stat rate_per_sec cumulative by host                        | total                  | total                 | 2.80e-16          |
| metrics ts rate_per_sec delta by host (40 hosts / 80 streams)       | total                  | total                 | 2.16e-16          |

Series names, order, counts, buckets, and every non-rate value are identical.
These values are Float64 sums of the same per-stream rates in a different
order. Example: bucket `257.0833333333333` vs `257.08333333333326`. The
original never defined that order: it followed hash-table output and thread
merge order. The original's own bits already differ between ClickHouse 25.3
and 26.10 on this data. On multi-block data, the original `avg`/`sum` also
returned different bits on repeated multi-threaded runs (checked on a scratch
ClickHouse 25.3). Overall totals come from a `()` grouping set. That uses
ClickHouse's keyed accumulation, which can differ from the no-key vectorized
path at this level; series and bucket values are bit-identical to separate
per-series queries in single-threaded checks.

An exact fallback (three scans for rate panels) would give up the largest
throughput gain below (41.6→101.3 req/s), so it isn't used. Behavior change:
the old bucket query's `LIMIT 48000` could drop trailing buckets once a panel
had more than 800 series. Bucket arrays now always cover the returned top 8.

## Performance (`before` → `gs-full`, ClickHouse 26.10.4.207)

Warm: 2 warmup + 7 samples, moving windows, query condition cache disabled;
cold: 3 samples. 0 performance failures. Read rows, result rows, memory, and CPU
come from `system.query_log` for one warm request.

| Scenario                                                            | queries | warm median ms   | cold median ms | read rows   | result rows | peak query MB | CPU ms |
| ------------------------------------------------------------------- | ------- | ---------------- | -------------- | ----------- | ----------- | ------------- | ------ |
| traces ts count by endpoint (200 groups)                            | 3→1     | 37.2→23.8 (1.6×) | 35.9→22        | 0.61M→0.20M | 9609→9      | 14→16         | 166→48 |
| traces ts count by endpoint high-card (600 groups)                  | 3→1     | 54.2→32.2 (1.7×) | 56.1→32.3      | 0.54M→0.18M | 35889→9     | 14→18         | 81→40  |
| traces ts error_rate by service (120 groups)                        | 3→1     | 29.5→21.4 (1.4×) | 31.4→22.3      | 0.61M→0.20M | 2889→9      | 14→15         | 134→42 |
| traces ts duration avg by service (120 groups)                      | 3→1     | 19.6→13.4 (1.5×) | 19→11.9        | 0.61M→0.20M | 4209→9      | 6→13          | 58→21  |
| traces ts duration p95 by service (120 groups)                      | 3→1     | 19.6→14.6 (1.3×) | 20.5→14.3      | 0.61M→0.20M | 4209→9      | 8→17          | 68→31  |
| traces ts ai total_tokens by model (40 groups)                      | 3→1     | 35.8→29.9 (1.2×) | 34.6→30.4      | 0.61M→0.20M | 2409→9      | 14→15         | 214→59 |
| traces stat count with previous window                              | 3→2     | 24.7→20.8 (1.2×) | 26.4→21.5      | 0.61M→0.41M | 17→17       | 5→5           | 48→28  |
| traces donut count by service (120 groups)                          | 2→1     | 17.1→10.5 (1.6×) | 17→10          | 0.41M→0.20M | 9→9         | 5→5           | 39→14  |
| logs ts error_rate by service (60 groups)                           | 3→1     | 32.6→14.5 (2.2×) | 15.5→15.4      | 0.54M→0.18M | 2049→9      | 5→6           | 49→16  |
| metrics ts cpu_busy avg by host (80 hosts)                          | 3→1     | 22→24 (0.9×)     | 28.6→20.7      | 0.38M→0.13M | 4809→9      | 5→8           | 44→26  |
| metrics ts histogram p95 by host (40 hosts)                         | 3→1     | 26→26.1 (1.0×)   | 27.4→27.1      | 0.26M→0.09M | 2409→9      | 25→30         | 43→32  |
| metrics ts rate_per_sec cumulative by host (80 hosts / 240 streams) | 3→1     | 47.7→45.3 (1.1×) | 47.8→46        | 0.38M→0.13M | 4809→9      | 17→26         | 120→48 |
| metrics stat rate_per_sec cumulative by host                        | 3→2     | 75.2→59.7 (1.3×) | 72→63.5        | 0.37M→0.25M | 17→17       | 16→17         | 107→56 |
| metrics ts rate_per_sec delta by host (40 hosts / 80 streams)       | 3→1     | 34.7→30.9 (1.1×) | 29.4→31.7      | 0.19M→0.06M | 2409→9      | 12→17         | 86→31  |

Concurrency 8 (3 rounds, 0 failures), successful requests/s:

| Scenario                                                            | before | gs-full      |
| ------------------------------------------------------------------- | ------ | ------------ |
| traces ts count by endpoint high-card (600 groups)                  | 32.7   | 136.9 (4.2×) |
| traces ts duration p95 by service (120 groups)                      | 105.0  | 204.5 (1.9×) |
| metrics ts histogram p95 by host (40 hosts)                         | 95.8   | 172.4 (1.8×) |
| metrics ts rate_per_sec cumulative by host (80 hosts / 240 streams) | 41.6   | 101.3 (2.4×) |

Single-request latency on small panels is within noise. `metrics ts cpu_busy avg`
moved 22→24 ms warm but 28.6→20.7 ms cold, with CPU down 44→26 ms. Peak
per-query memory rises slightly because one query now holds all grouping
levels. Total memory across a request's queries falls.

## Metrics live refresh

Metrics live mode used a bare 2s `setInterval` that called `invalidateAll()`.
It kept polling in hidden tabs, and a slow response could stack overlapping
refreshes. It now uses the shared `startAutoRefresh` helper. The helper pauses
while the tab is hidden and refreshes as soon as it becomes visible. It now also
skips a tick while the previous refresh is still running. Manual refresh, time
filters, range-mode live, and navigation are unchanged.

The numbers come from a Playwright probe against the real app (disposable
Postgres/ClickHouse/MinIO, Vite dev server). It loaded `/a/<app>/metrics/live.cpu?live=1`.
The probe isn't a release gate. The timing rules are covered by
`tests/unit/shared/auto-refresh.test.ts`.

| Measure                                                                 | before        | after         |
| ----------------------------------------------------------------------- | ------------- | ------------- |
| Visible steady state, 10s: `__data.json` requests / ClickHouse queries  | 5 / 30        | 5 / 30        |
| Hidden tab, 8s: requests / ClickHouse queries                           | 4 / 24        | 0 / 0         |
| Data responses delayed 5s, 12s window: requests started / max in flight | 6 / 3         | 2 / 1         |
| New value visible after becoming visible again                          | 1864 ms       | 120 ms        |
| Open-metric value freshness / new catalog entry visible                 | 921 / 1874 ms | 902 / 1868 ms |

Visible steady-state cost is unchanged. SvelteKit already skips the root and app
layout data nodes on these refreshes (`skip, skip, data, data`). Invalidating
only the metrics catalog was measured and gave no reduction, so it isn't used.
The metric page's server `load` calls `parent()`, which makes the server run
every parent layout load on each refresh. Reducing that per-tick server work
means resolving the open metric without `parent()`. `getMetricsExplorer` returns
an app-wide catalog, and the page takes `catalog[0]` as the selected metric,
which looks wrong when an app has several metrics. That should be addressed with
the explorer/metric-definition work, not here.
