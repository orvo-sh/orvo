# Traces list pagination and trace charts: curated report

Scope: `TracesService.getTraces` (trace list, cursor pagination) and the overview trace
charts (`getTraceMetrics`, plus `getTraceServiceSummary`, `getTraceSummary` and
`getTracesTrend` as unchanged controls). The service change is in commit
`perf(traces): rank trace pages before aggregating root and service columns`.

## What changed

- **`getTraces`**: before, the query grouped every span in the window by `trace_id` and
  built every column for every trace: six `argMin` root-span picks, including the
  `span_attributes` map, plus two `groupUniqArray` service/environment sets. Then it
  sorted and applied `LIMIT`. Now an inner `trace_id IN (…)` subquery ranks traces using
  only their sort and filter values (root name, start, end, span count, error count),
  applies the same outer filters and cursor, and keeps `limit + 1` ids. The page's root
  span, attributes and service sets are then aggregated only for those traces, with the
  same span-level `WHERE`, so every trace's aggregate covers exactly the same spans as
  before. The final `ORDER BY sort, trace_id` is unchanged, and `trace_id` breaks ties
  totally.
- **Cursor lookup**: the cursor's sort value used to group the whole window and then
  filter on `trace_id`. It now filters on `trace_id` before grouping. That gives the same
  group, the same empty result for a missing or foreign cursor, and the same SQL shape.
- **`getTraceMetrics`**: the bucket query and the current-window summary query read the
  same rows. They are now one query, `GROUP BY GROUPING SETS ((bucket_index), ())`, and
  `grouping(bucket_index)` marks the summary row. The previous-window query is unchanged.
  The expressions stay the same: `count()`, `countIf(status_code = 2)` and
  `quantile(0.95)(duration_ns / 1000000)`.

No migration, cache, rollup routing, cutoff, filter or access change. The API, cursor
format and response shape are unchanged.

## Method

- `pnpm bench:run traces`, a new registered suite (`tools/benchmarks/src/suites/traces.ts`),
  runs against disposable testcontainer ClickHouse only.
- **Fixture app (`fx`)**: 104 spans built to break things:
  - three-way ties in start time, duration, span count and name
  - roots that are not the earliest span, roots with `0000000000000000` or missing
    parents, and a trace with no root
  - a child before the window, spans exactly at both window bounds, and one after the end
  - error children, an environment taken from the resource attribute
  - colliding trace ids in another app (`fx-other`)
  - late spans written in a second part that extend duration, add errors or services,
    or add a root
- **Fixture scenarios**: 4 sort keys × 2 directions, plus every list filter family:
  services, environments, scopes, keys, status codes, statuses, operations, trace ids,
  search, min/max duration, and `trace.*`, `span.*`, `resource.*`, `dependency.name` and
  `status.message` conditions. Cursor edge cases cover a missing trace, a filtered-out
  trace, another app's trace, and a trace outside the window. Chart fixtures cover 10, 60
  and 240 buckets, a boundary window, an empty window and app isolation. Every list
  scenario follows `nextCursor` through all pages and records each page verbatim.
- **Bench app**: 700,000 traces (1 to 12 spans, 4,557,201 spans) over 7 days, plus a
  noisy neighbour app with 2,274,984 spans in the same table. Late spans for every 97th
  trace go into a separate unmerged part (14 active parts, merges stopped). Windows are
  1 h, 24 h and 7 d. Pages are 250 rows (the trace page's limit), first and deep (page 2,
  5 or 10, reached by walking the real cursors).
- **Defaults**:
  - cold samples are taken after dropping the mark, uncompressed, page and other caches
  - warm windows move by `+1.013 s` per sample
  - `use_query_condition_cache = 0`
  - 3 warmup rounds, 15 warm and 3 cold samples
  - concurrency 8 × 3 rounds on the four most-used scenarios
- Server rows, bytes, CPU and peak memory come from `system.query_log` (medians). Any
  failed request fails the run.
- **Strict comparison**: canonical JSON equality of all 76 correctness outputs. The suite
  normalizes only output the unchanged service already leaves unspecified, because
  identical baseline runs differed on each:
  - `groupUniqArray` set order (`service_names`, `deployment_environments`)
  - `ORDER BY total DESC` ties in the service summary
  - bench-window `quantile(0.95)` values above the 8,192-sample reservoir; these are kept
    in `<label>.sampled.json` and reported below
    Fixture p95 values are below the reservoir size and are compared exactly. The runs
    below masked every bench chart p95; the suite now masks only a p95 whose own `total`
    exceeds 8,192 (see "Sampled p95" below).

## Results: ClickHouse 26.10.4.207 (latest)

`before` = `d986375` (suite only, service unchanged); `after` = `1a24a60`. Both runs
were clean (`gitDirty: false`), on an Intel Core Ultra 9 275HX (24 threads), Node v22.23.2.
The two runs used the suite's original seed SQL. The later 25.3 fix (`70a2fc8`) produces
identical seed values; the checksum was checked on both images.

Correctness: **76 scenarios, mismatched 0, missing 0, extra 0, unstable 0**, and 0
performance failures in either run.

| Scenario (bench app)            | warm median ms | Δ    | warm p95 ms  | cold median ms | rows read   | CPU ms/request | peak mem MB |
| ------------------------------- | -------------- | ---- | ------------ | -------------- | ----------- | -------------- | ----------- |
| list 1h start desc p1           | 34.2→18.0      | −47% | 39.2→19.6    | 35.6→20.8      | 0.03M→0.06M | 40→16          | 21→6        |
| list 24h start desc p1          | 196.1→66.2     | −66% | 229.6→70.7   | 294.2→62.1     | 0.65M→1.30M | 1242→300       | 354→54      |
| list 24h start desc p10         | 301.1→78.2     | −74% | 457.2→82.2   | 324.8→79.8     | 1.04M→1.70M | 1909→329       | 1011→55     |
| list 7d start desc p1           | 1590.7→183.3   | −88% | 1925.4→202.7 | 1550.7→185.8   | 4.56M→6.16M | 12172→1111     | 3422→395    |
| list 7d start desc p5           | 1571.6→223.8   | −86% | 1698.4→275.5 | 1510.8→187.2   | 4.62M→6.21M | 11323→1326     | 2917→397    |
| list 24h start asc p1           | 284.9→90.3     | −68% | 334.6→102.8  | 298.2→78.7     | 0.65M→1.30M | 1907→424       | 995→54      |
| list 24h duration desc p1       | 337.1→76.1     | −77% | 499.3→90.2   | 343.1→95.8     | 0.65M→1.30M | 2121→374       | 993→71      |
| list 24h duration desc p10      | 303.4→88.7     | −71% | 338.2→94.4   | 503.5→86.2     | 1.01M→1.66M | 1914→401       | 993→71      |
| list 24h span_count desc p1     | 277.6→60.1     | −78% | 308.5→66.2   | 294.2→60.3     | 0.65M→1.30M | 1831→288       | 990→63      |
| list 24h span_count asc p5      | 294.6→59.3     | −80% | 354.3→61.1   | 306.3→62.1     | 0.68M→1.07M | 1891→212       | 993→64      |
| list 24h trace_name asc p1      | 295.8→78.8     | −73% | 334.9→82.9   | 282.0→78.2     | 0.65M→1.30M | 1926→408       | 989→116     |
| list 24h service filter p1      | 100.4→26.4     | −74% | 119.2→31.0   | 123.9→28.4     | 0.05M→0.10M | 97→24          | 121→14      |
| list 24h status error p1        | 271.9→66.3     | −76% | 298.8→76.2   | 281.4→66.6     | 0.65M→1.30M | 1783→296       | 995→62      |
| list 24h status error p2        | 294.5→79.7     | −73% | 337.3→83.4   | 308.0→76.0     | 0.85M→1.50M | 1805→329       | 990→63      |
| list 24h search p1              | 35.3→41.6      | +18% | 47.1→45.4    | 34.1→44.2      | 0.65M→1.18M | 119→136        | 22→13       |
| list 24h resource attr cond. p1 | 115.5→69.6     | −40% | 157.4→90.6   | 103.3→68.5     | 0.65M→1.27M | 628→315        | 132→52      |
| list 24h duration cond. p1      | 467.5→79.2     | −83% | 548.5→88.3   | 390.4→74.6     | 0.65M→1.30M | 1466→385       | 701→71      |
| metrics 1h                      | 8.2→6.8        | −17% | 9.8→7.9      | 9.4→7.3        | 0.10M→0.07M | 16→11          | 5→9         |
| metrics 24h                     | 22.6→14.5      | −36% | 23.8→15.7    | 26.2→14.2      | 1.96M→1.31M | 106→91         | 10→26       |
| metrics 7d                      | 71.6→36.7      | −49% | 106.2→38.8   | 74.9→36.5      | 9.12M→4.57M | 672→236        | 13→33       |
| service summary 24h (unchanged) | 19.1→14.5      | −24% | 26.4→17.1    | 21.2→12.7      | 1.30M→1.30M | 70→86          | 15→13       |
| trace summary 24h (unchanged)   | 102.7→57.8     | −44% | 117.2→66.7   | 109.9→52.1     | 0.65M→0.65M | 224→261        | 40→47       |
| traces trend 24h (unchanged)    | 120.3→111.9    | −7%  | 127.9→137.6  | 116.5→108.8    | 1.30M→1.30M | 472→425        | 88→88       |

The three unchanged queries are controls. Their latency moved by up to 44% while rows
read stayed identical and CPU moved both ways, so treat single-digit and low-double-digit
latency deltas as within noise. The list gains are 3–8× and are backed by 4–11× less
server CPU and 5–18× less peak memory per request.

Concurrency (8 workers × 3 rounds, moving windows, 0 failures in both runs):

| Scenario                  | successful req/s | latency median ms | latency p95 ms | CPU ms/request |
| ------------------------- | ---------------- | ----------------- | -------------- | -------------- |
| list 24h start desc p1    | 6.77→25.82       | 1022.5→289.2      | 1197.4→312.5   | 2478→701       |
| list 24h start desc p10   | 5.64→24.26       | 1308.3→299.9      | 1544.9→329.7   | 3400→741       |
| list 24h duration desc p1 | 5.09→21.67       | 1472.5→348.5      | 1640.5→371.2   | 3471→871       |
| metrics 24h               | 59.95→99.17      | 103.7→50.2        | 131.8→78.7     | 197→155        |

## Results: ClickHouse 25.3.14.14 (compatibility)

These runs are shorter: 1 warmup, 5 warm samples, 1 cold sample, no concurrency.

- `before-253`: the service code of `d986375` plus the seed-SQL fix `70a2fc8`, run from
  a temporary clean commit (`685e9de`) that has since been deleted.
- `after-253`: `70a2fc8`.

Correctness: **76 scenarios, mismatched 0, missing 0, extra 0, unstable 0**, and 0
failures.

| Scenario                   | warm median ms | Δ    | CPU ms/request | peak mem MB |
| -------------------------- | -------------- | ---- | -------------- | ----------- |
| list 1h start desc p1      | 29.6→27.0      | −9%  | 27→27          | 17→9        |
| list 24h start desc p1     | 249.3→69.1     | −72% | 2375→448       | 1323→137    |
| list 24h start desc p10    | 277.3→78.5     | −72% | 2566→477       | 1321→130    |
| list 7d start desc p1      | 1106.4→180.1   | −84% | 20024→2097     | 4929→369    |
| list 24h duration desc p10 | 262.5→85.6     | −67% | 2466→561       | 1319→147    |
| list 24h trace_name asc p1 | 308.5→83.3     | −73% | 2851→640       | 1327→276    |
| list 24h search p1         | 42.2→31.5      | −25% | 123→110        | 26→42       |
| metrics 24h                | 34.6→23.8      | −31% | 164→99         | 10→14       |
| metrics 7d                 | 97.5→41.0      | −58% | 779→381        | 15→19       |

`GROUPING SETS` / `grouping()` behave the same on 25.3 (the summary row has
`grouping = 1`). Every fixture chart output matches exactly.

## Sampled p95 on large bench windows

`quantile(0.95)` is ClickHouse's reservoir sampler (8,192 samples). Above that size its
result depends on how rows are split across threads, which is not deterministic:

- Runs of the **unchanged** `getTraceMetrics` code (`before`, `v1-quick`,
  `v2-prewhere-quick` exploration runs) disagree in 57/62 and 41/62 of the sampled 7d
  values.
- 7d summary p95 across baseline-code runs was 2034.5, 2070 and 2064.5 ms (2104.5 and
  2060 in smoke). The candidate gave 2114.5 and 2000 ms, which is inside the same spread.
- 1h and 24h sampled values were identical between `before` and `after`.

The algorithm, precision and expression are unchanged. Every window at or below 8,192
spans, including all fixtures and the new integration test, is compared exactly. Rebuilding
the masked values from `before`/`after` (and `before-253`/`after-253`) `sampled.json` shows
62 of the 203 masked bench p95 values per run come from populations of at most 8,192 spans
(60 of the 1h buckets, one 7d bucket, one service); all 62 are identical before and after on
both images. The suite now compares those exactly and masks only p95 values whose own
`total` is above 8,192, so runs recorded before this change are not comparable for those
nodes.

## Trace chart rollup (`trace_metrics_1m`) and aggregate projections: not eligible

Evidence comes from a disposable 26.10.4.207 and 25.3.14.14 container (70k traces, 24h
window). The results were identical on both:

| Check                                                               | Result                                                                                                                 |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Chart semantics (all span kinds) vs rollup (`WHERE kind IN (2, 5)`) | raw `count()` 64,984 vs rollup `sum(request_count)` 10,000 → would change totals and error rates                       |
| Quantile algorithm                                                  | the same 10,000 spans: reservoir `quantile` 2872.45 ms vs rollup t-digest 2869.74 ms                                   |
| Bucket and window alignment                                         | chart buckets are `rangeMs / bucketCount` from a millisecond start (presets use `now()`); the rollup is minute-grained |
| Retried insert with the ingest `insert_deduplication_token`         | `traces_raw` keeps 10 rows; `trace_metrics_1m` counts 20 (its MV does not deduplicate)                                 |
| Aggregate projection `GROUP BY app_id, toStartOfMinute(start_time)` | not chosen for the real chart SQL (`projections: []`, all 64,984 rows read)                                            |
| The same projection on a minute-aligned query                       | chosen (10,080 rows read), but merged reservoir states give p95 2035.45 vs raw 2025.90 over 16,234 rows                |

Routing to the rollup would substitute a different span population, quantile algorithm
and time grid, and would double count retried inserts. An aggregate projection that keeps
raw semantics is not used for the real bucket boundaries, and where it is used it changes
the sampled p95. So neither was adopted, and no migration was added. The exact
repeated-scan reduction above (`GROUPING SETS`) was used instead. Folding the service
summary's two scans the same way would add a per-(service, bucket) quantile state to the
bucket grouping set, for a ~19 ms query, so it was left unchanged.

## Tests and checks

- `apps/app/tests/integration/traces/traces.test.ts` (real ClickHouse) now has 5 tests,
  all passing:
  - **New:** duration-sorted cursor pages under a service filter report each trace's
    duration, span count, errors and services from the filtered spans only.
  - **New:** trace metrics return the window summary (6 spans, 2 errors, p95 3773.5 ms)
    separately from its 10 buckets.
  - **Changed fixture:** a slow failing span from another service in a page trace, which
    also strengthens the existing filter/pagination test.
- The new tests pass on the original implementation. Both fail when the page query drops
  the span filter, and the metrics test fails when the summary and bucket rows are
  swapped. The existing pagination test fails on that broken variant too.
- These also pass: `tests/integration/traces/*`, `tests/integration/deployments/*` (10
  tests), and app unit tests (37 files, 184 tests).
- `eslint` on the changed app files: clean.
- `@orvo/benchmarks` `check-types` and `lint`: clean.
- `svelte-check` reports 26 errors in 5 files this change does not touch:
  `lib/server/container.ts` (21), `lib/server/workers/index.ts` (2), `hooks.server.ts`,
  `routes/api/mcp/+server.ts` and `routes/oauth/authorize/+page.server.ts`. All are
  `string | undefined` env typing in this worktree and were already there.

## Rollout cost, compatibility and limits

- No schema, migration, backfill or write-path change. The cost is query text only, and
  it works on ClickHouse 25.3 and current.
- Rows read for list pages go up, for example 0.65M → 1.30M on 24h. That is because the
  page-detail pass reads the window's filter columns again, plus heavy columns from the
  selected traces' granules. CPU, memory and latency still fall.
- **Regression:** a selective full-text `search` (24h, `route-17`) went 35→42 ms median on 26.10, because the text predicate runs in both passes. On 25.3 it
  went 42→32 ms. An explicit `PREWHERE trace_id IN (…)` variant made every other list
  scenario slower (24h start desc 63→100 ms), so it was rejected.
- **Search fallback rejected.** Integration runs `int-search-old` (original list query) and
  `int-search-new` (26.10, `--only search`, 77/77 outputs identical) measured the selective
  search at 29.7→40.6 ms and a new broad search (`SELECT`, matches about half the child
  spans) at 115.4→65.3 ms (CPU 688→296 ms, peak memory 186→52 MB). Sending searches down
  the original path would save about 11 ms on selective searches and cost about 50 ms on
  broad ones. Selectivity is not known before the query runs, so searches keep the two-pass
  query.
- The list query is one SQL statement, but its two reads of `traces_raw` can see different
  part sets if an insert lands between them. A span arriving in that gap can be counted in
  a page trace's aggregate after the ranking pass. Cursor pagination over live data
  already has this class of race between pages.
- **Pre-existing, unchanged behaviour** (kept identical, recorded in the fixtures):
  - `span.*` attribute conditions in `getTraces` failed with "aggregate function in WHERE".
    The unqualified `span_attributes` resolved to the `argMin(…) AS span_attributes`
    alias, on both 25.3 and 26.10. Fixed during integration by qualifying the map column
    as `traces_raw.<column>`, with an integration test that fails on the old code. The
    fixture `fx list condition span attr` now returns its trace instead of the error, so it
    differs from the `before`/`after` runs above by design.
  - Spans exactly at the window start count in both the current and the previous-window
    chart summaries.
  - `groupUniqArray` service order is unspecified, and the trace table shows
    `service_names[0]`.
  - `trace_metrics_1m` double counts retried inserts. Nothing reads it today except app
    deletion.

## Re-running

```bash
# Baseline: check out the suite commit before the service change, record `before`
pnpm bench:run traces --profile full --label before
# Candidate
pnpm bench:run traces --profile full --label after --compare before
pnpm bench:compare traces before after   # strict output comparison + Markdown table
# ClickHouse 25.3
pnpm bench:run traces --profile full --label after-253 --compare before-253 \
  --image clickhouse/clickhouse-server:25.3 --samples 5 --cold 1 --warmup 1 --concurrency 1
# Fast exact check without the 4.5M-span seed
pnpm bench:run traces --profile fixtures --label fx
```
