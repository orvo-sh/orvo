# Next optimizations: consolidated integration report

Five performance areas were integrated on `perf/integration-gzyw60if` on top of `main` at
`b45e8e6`. Each section gives the measured result, how correctness was checked, the rollout
cost and what is left. The per-area reports hold the full tables and commands:

- [Traces list and charts](traces.md)
- [Dashboard panels and metrics live refresh](dashboard-panels.md)
- [Telemetry writer delivery](ingest-delivery.md)

All runs used disposable containers on one machine (Intel Core Ultra 9 275HX, 24 threads),
serialized through one lock. Raw runs stay in the gitignored `tools/benchmarks/runs/`.

## Summary

| Area                         | Change                                                                  | Headline result                                                      | Exactness                                                                   |
| ---------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1. Trace list pages          | Rank traces on light per-trace values, then aggregate the page only     | 24h p1 196→66 ms, 7d p1 1591→183 ms, 8× concurrency 6.8→25.8 req/s   | 76/76 outputs identical on ClickHouse 26.10 and 25.3                        |
| 2. Trace charts              | Buckets and window summary in one `GROUPING SETS` scan; rollup rejected | 7d 72→37 ms, rows read 9.1M→4.6M                                     | Identical; p95 masked only above the 8,192-sample reservoir                 |
| 3. Dashboard panels          | One `GROUPING SETS` scan per panel instead of 2–3                       | 3× fewer rows read, result rows thousands→9, 8× concurrency 1.8–4.2× | 49/52 bit-exact; 3 counter-rate panels differ by ≤2.8e-16 relative (~1 ULP) |
| 4. Metrics live refresh      | Shared refresh helper: pause when hidden, never overlap                 | Hidden tab 4→0 requests per 8 s; slow server 3→1 in flight           | Visible cost and freshness unchanged                                        |
| 5. Telemetry writer delivery | Concurrent slots and batched PostgreSQL accounting                      | 1.22–3.33× envelopes/s (full), 1.04–3.41× (integrated smoke)         | Exact end state in PostgreSQL, ClickHouse and NATS; same ClickHouse parts   |

## 1. Trace list pages (`getTraces`)

- **Change:** the first pass ranks traces using only the sort key, duration, span and error
  counts and the root name, all from the same span filter. Root-span, attribute, service and
  environment columns are then aggregated only for the selected page. The cursor lookup reads
  only the cursor's trace. The API, cursor format and response shape are unchanged.
- **Metrics (26.10, full profile, 4.56M spans over 7 days):**
  - 24h first page: 196→66 ms
  - 24h page 10: 301→78 ms
  - 7d first page: 1591→183 ms
  - CPU per request: 4–11× lower
  - Peak memory per request: 5–18× lower
  - 8× concurrency: 6.8→25.8 req/s

  On 25.3: 24h p1 249→69 ms, 7d p1 1106→180 ms.

- **Correctness review at integration:**
  - Every outer filter (trace id, name, status, duration, span count, operations, trace ids,
    cursor) uses only columns the ranking pass produces.
  - Both passes share the same span `WHERE` (inclusive time bounds, search, services and inner
    conditions), and the ranking pass breaks ties on `trace_id`.
  - Fixtures with a missing, filtered-out, foreign-app or out-of-window cursor match exactly,
    as do the late-span fixtures in an unmerged part.
- **Selective text search regression, kept and measured:** search makes the text predicate
  run in both passes. The integration runs `int-search-old` and `int-search-new` (26.10, 77/77
  outputs identical) measured:

  | Search                 | Before (warm / cold) | After (warm / cold) | Rows read   | CPU        | Peak memory |
  | ---------------------- | -------------------- | ------------------- | ----------- | ---------- | ----------- |
  | Selective (`route-17`) | 29.7 / 29.6 ms       | 40.6 / 46.5 ms      | 0.65M→1.18M | 102→135 ms | 22→13 MB    |
  | Broad (`SELECT`, new)  | 115.4 / 121.5 ms     | 65.3 / 68.8 ms      | 0.65M→1.30M | 688→296 ms | 186→52 MB   |

  Sending searches back to the original query would save about 11 ms on selective searches
  but add about 50 ms on broad ones, and selectivity isn't known in advance. So there is no
  fallback, and the small absolute regression on selective searches is accepted. A forced
  `PREWHERE` variant was rejected earlier because it slowed every other list query.

- **Fixed during integration:** `span.*` attribute filters on the trace list always failed
  with "aggregate function in WHERE". The unqualified `span_attributes` resolved to the page's
  `argMin(...) AS span_attributes` alias. The map column is now qualified as
  `traces_raw.<column>`. The new integration test fails on the old code (`success: false`)
  and passes with the fix.
- **Cost and limits:**
  - No schema or migration change.
  - List pages read more rows (for example 0.65M→1.30M on 24h), while CPU, memory and latency
    still fall.
  - The two passes can see different part sets if an insert lands between them. A span can
    then be counted after its trace was ranked; cursor pagination over live data already has
    this race between pages.

## 2. Trace charts (`getTraceMetrics`) and the rejected rollup

- **Change:** one `GROUP BY GROUPING SETS ((bucket_index), ())` scan returns the buckets and
  the current-window summary. The previous-window summary is still its own query. The
  `quantile(0.95)` expression is unchanged.
- **Metrics:**
  - 7d: 72→37 ms, rows 9.12M→4.57M
  - 24h: 23→15 ms
  - 8× concurrency on the 24h chart: 60→99 req/s
  - 25.3, 7d: 98→41 ms
- **Empty window:** ClickHouse emits the `()` row even for empty input on 26.10 and 25.3
  (checked with `clickhouse local`). The empty fixture matches exactly.
- **Percentile method and sampling:** `quantile(0.95)` keeps a reservoir of 8,192 samples.
  Above that size its result varies between identical runs of the unchanged code: 57 of 62
  sampled 7d values differed between baseline runs.
  - The worker's suite masked every bench-app chart p95. Rebuilding the masked values from the
    raw `sampled.json` showed that 62 of 203 come from populations of at most 8,192 spans. All
    62 are identical before and after, on both images.
  - The suite now masks only a p95 whose own `total` exceeds 8,192, so regressions in smaller
    buckets are caught. Fixture p95 values are always compared exactly.
- **Rollup `trace_metrics_1m` and aggregate projections: rejected** (identical results on
  26.10 and 25.3):
  - **Span kinds:** the rollup holds only kinds 2 and 5, so 10,000 spans vs 64,984 raw over
    the same window.
  - **Percentile method:** t-digest vs reservoir quantile, 2869.74 vs 2872.45 ms on the same
    spans.
  - **Time grid:** the rollup is per minute; chart buckets are not.
  - **Retries:** a retried insert with the ingest dedup token counts 20 in the rollup vs 10 raw.
  - **Projection:** a minute-level aggregate projection isn't chosen for the real chart SQL.
    Where it is chosen, it changes p95 (2035.45 vs 2025.90 ms).

  No migration was added.

- **Pre-existing, unchanged:** a span exactly at the window start counts in both the current
  and the previous-window summary.

## 3. Dashboard panels (`getPanelData`)

- **Change:**
  - Time-series panels went from 3 queries to 1. Other panel types went from 2 queries to 1,
    and stat panels keep one extra previous-window query, now filtered to the top series.
  - One `GROUP BY GROUPING SETS ((bucket, name), (name), ())` evaluates the panel's own
    aggregate expression over raw rows at each level and returns the total plus the top 8.
  - No partial-state merging. An earlier merged-state candidate drifted by up to 1.27e-14
    relative and was replaced.
- **Metrics (26.10, full profile):**
  - About 3× fewer rows read on every time-series scenario.
  - Result rows down from 2,049–35,889 to 9.
  - CPU per request lower in all 14 scenarios.
  - 8× concurrency, successful req/s: high-cardinality endpoints 32.7→136.9, p95 by service
    105→204.5, histogram p95 by host 95.8→172.4, counter rate by host 41.6→101.3.
  - Peak memory per query rises slightly (one query holds every level); total memory per
    request falls.
- **Exactness, with a strict bit-exact comparator** (relative-difference stats only diagnose
  a mismatch and never pass one; no broad epsilon is added):
  - Fixtures: 38/38 bit-exact on 26.10 and 25.3.
  - Full run (`gs-full` vs `before`): 49/52 bit-exact. The 3 counter-rate panels differ only
    in Float64 sums of the same per-stream rates added in a different order: at most 2.8e-16
    relative, with 0 structural differences, 0 missing, and 0 extra. Because the comparator is
    strictly bit-exact, `gs-full` vs `before` reports `ok=false` / exit 1 on those 3 panels.
  - The original never fixed that summation order, and its own bits already differ between
    25.3 and 26.10.
  - Profile-matched integration fixtures verification (`int-fx-verify` vs `before-fx-main`):
    38/38 bit-exact, `ok=true`, exit 0 (`0` mismatched, `0` missing, `0` extra).
- **Integration review:**
  - Bucket, series, coverage, `groups` and units match the original definitions at levels
    0, 2 and 3.
  - The counter-rate stat panel's series filter now runs before `lagInFrame`. That is safe
    because metric group-bys (host name, service name) are part of the stream key, so the
    filter removes whole streams.
  - Empty sum and count panels still return a total of 0, because the `()` row exists for
    empty input. Empty rate panels still return `null`.
- **Behavior change:** the old bucket query's `LIMIT 48000` could drop trailing buckets once
  a panel had more than 800 series. Bucket arrays now always cover the returned top 8.
- **Not done:** an exact three-scan fallback for counter-rate panels. It would cost their 2.4×
  throughput gain to remove a difference of about 1 ULP.

## 4. Metrics live refresh

- **Change:** metrics live mode uses the shared `startAutoRefresh` helper instead of a bare
  2 s `setInterval`. The helper now skips a tick while the previous refresh is still running,
  which also applies to the other routes that use it.
- **What stays the same:** focus refresh stays off, as before. Manual refresh, time filters,
  range mode and navigation are unchanged. Access is still checked in `hooks.server.ts` on
  every data request.
- **Measured at the entry point** (Playwright probe counting `__data.json` responses and
  ClickHouse `query_log`, against the real app):

  | Measure                                   | Before                 | After                  |
  | ----------------------------------------- | ---------------------- | ---------------------- |
  | Visible tab, 10 s                         | 5 requests, 30 queries | 5 requests, 30 queries |
  | Hidden tab, 8 s                           | 4 requests, 24 queries | 0 requests, 0 queries  |
  | Responses delayed 5 s, 12 s window        | 6 started, 3 in flight | 2 started, 1 in flight |
  | Value shown after the tab becomes visible | 1864 ms                | 120 ms                 |
  | Value freshness / new catalog entry       | 921 / 1874 ms          | 902 / 1868 ms          |

  The probe isn't committed because it uses fixed waits. The no-overlap and hidden-tab rules
  are release-gated in `tests/unit/shared/auto-refresh.test.ts`; the overlap test fails on the
  old helper.

- **Remaining:**
  - The metric page's `load` calls `parent()`, so every tick reruns all parent layout loads.
    Cutting that per-tick cost means resolving the open metric without `parent()`.
  - The page takes `catalog[0]` from an app-wide catalog. That looks wrong for apps with
    several metrics and should be fixed separately.

## 5. Telemetry writer delivery

- **Change:**
  - Each writer runs `WRITER_CONCURRENCY` slots (default 3, at most 16, and below
    `POSTGRES_MAX_CONNS`).
  - A slot fetches one envelope. Only while the stream reports a backlog, it takes more
    already-queued envelopes, up to `WRITER_BATCH_SIZE` (16) and 2 MiB, in one `no_wait` pull.
  - One PostgreSQL transaction covers the batch's receipts, usage and first-received updates.
    Apps are locked `FOR KEY SHARE` in id order.
  - ClickHouse still gets one insert and one dedup token per 1,000-record receipt chunk.
- **Metrics:**
  - Full profile, `before-r2` (writer built from `4a835e6`) vs `after-v4`:
    - 1.22–3.33× envelopes/s
    - accepted-to-queryable p95 down, for example 1911→595 ms on multi-app mixed
    - 0 deadlocks or errors
    - identical ClickHouse part counts
  - Integrated smoke, writer built from `main` (`b45e8e6`) vs this branch: 1.04–3.41×
    envelopes/s, 7/7 exact end state.
- **Independent review of the four blocking findings, all fixed:**
  1. **Stable dedup tokens:** each token is computed per receipt chunk, byte-identical to the
     previous derivation, so a regrouped retry and old and new writers share tokens. The test
     holds the first insert in an HTTP proxy, retries with different batch mates, then replays
     the held insert: no duplicate rows, and usage counted once.
  2. **Readiness reserve:** concurrency must be at most `POSTGRES_MAX_CONNS - 1`, or the
     writer refuses to start. Each delivery uses one transaction. Tested with every slot busy.
  3. **Leases and shutdown:** every fetched message gets progress ACKs until it is settled,
     under a lock, so no progress ACK can follow a NAK. After SIGTERM, envelopes that haven't
     started are NAKed. Tested.
  4. **Poison isolation:** redeliveries and self-telemetry are never batched. After a batch
     error, every envelope's retry runs alone. Tested.
- **Rollout:**
  - Reprovision the consumer (`max_batch` 1→16, `make provision`). An unprovisioned broker
    still drains one envelope per slot (tested).
  - The ClickHouse client now defaults to 20 open connections.
  - Budget writer pools as `WRITER_CONCURRENCY + 1` connections.
- **Accepted residuals:**
  - While old and new writers overlap during a rolling deploy, an old writer's `FOR SHARE`
    and a new writer's `FOR KEY SHARE` can deadlock. PostgreSQL aborts one transaction and the
    envelope is retried with no data effect.
  - If a stale backlog count makes nats.go fall back to a waiting pull, a reply that lands in
    its last ~20 ms waits in the subscription buffer without progress ACKs until the next fetch.
    The worst case is one AckWait redelivery; receipt locking and stable chunk deduplication protect duplicate processing under the existing delivery contract.

## Integration checks (final tree)

| Check                                                                                               | Result                                                                                           |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm --filter app test:unit`                                                                       | 39 files, 187 tests passed (exit 0)                                                              |
| `pnpm --filter app test:integration`                                                                | 24 files, 109 tests passed (exit 0)                                                              |
| `go test -race -count=1 ./...` (`apps/ingest`)                                                      | 9 packages passed (`test/ingest` 156 s); `go vet` clean (exit 0)                                 |
| ESLint on changed app files; benchmarks `tsc`, ESLint, Prettier                                     | Clean (exit 0)                                                                                   |
| `pnpm --filter app check` (with gitignored `apps/app/.env` copied from `apps/app/.env.example`)     | 0 errors, 0 warnings (exit 0)                                                                    |
| `pnpm bench:run traces --profile fixtures --label int-fx-verify --compare before-fx-spanfix`        | 53/53 fixtures identical, `ok=true`, 0 mismatched/missing/extra (exit 0); `bench:compare` exit 0 |
| `pnpm bench:run dashboard-panels --profile fixtures --label int-fx-verify --compare before-fx-main` | 38/38 fixtures bit-exact, `ok=true`, 0 mismatched/missing/extra (exit 0); `bench:compare` exit 0 |
| `pnpm bench:compare ingest-delivery int-smoke-before int-smoke-after`                               | 7/7 exact end state, 0 deadlocks, 1.04–3.41× envelopes/s (exit 0)                                |

### Baseline provenance and known non-zero strict checks

- **Env-complete `svelte-check`:** copying the tracked safe placeholder file
  `apps/app/.env.example` to gitignored `apps/app/.env` in the integration checkout lets
  `svelte-kit sync` type `$env/dynamic/private` keys cleanly (`0 errors, 0 warnings`). Without
  `apps/app/.env`, `svelte-check` reports 27 pre-existing `string | undefined` env-typing errors
  across 5 files untouched by this branch (`container.ts`, `workers/index.ts`, `hooks.server.ts`,
  `routes/api/mcp/+server.ts`, `routes/oauth/authorize/+page.server.ts`).
- **`dashboard-panels` `before-fx-main` baseline:** recorded on ClickHouse 26.10.4.207 with
  `--profile fixtures` in a disposable scratch clone of this branch with
  `apps/app/src/lib/server/services/dashboard/methods/get-panel-data.ts` checked out at `main`
  (`b45e8e6`). Cross-checked 38/38 byte-identical to the 38 fixture entries in the worker's
  preserved `before.outputs.json` (`4a835e6`, whose `get-panel-data.ts` is identical to `b45e8e6`).
- **`traces` `before-fx-spanfix` and `before-fx-main` baselines:** both recorded on ClickHouse
  26.10.4.207 with `--profile fixtures` in the same disposable scratch clone:
  - `before-fx-main` checked out `get-traces.ts`, `get-trace-metrics.ts`, and `shared.ts` at
    `main` (`b45e8e6`); cross-checked 53/53 byte-identical to the 53 fixture entries in the
    worker's preserved `before.outputs.json` (`d986375`). Strict comparison
    `pnpm bench:compare traces before-fx-main int-fx-verify` exits 1 as expected with
    `mismatched=1` (`fx list condition span attr`), `missing=0`, `extra=0`: 52/53 fixtures are
    bit-identical, and `fx list condition span attr` intentionally changed from an
    `ILLEGAL_AGGREGATION` error (`success: false`) to returning the matching trace (`success: true`)
    under bugfix commit `56f65dc`.
  - `before-fx-spanfix` kept `get-traces.ts` and `get-trace-metrics.ts` at `main` (`b45e8e6`)
    with only bugfix `56f65dc` (`shared.ts`) applied, isolating the two performance rewrites.
    Both `bench:run --compare before-fx-spanfix` and `bench:compare traces before-fx-spanfix int-fx-verify`
    exit 0 (`53/53` identical, `0` mismatched/missing/extra).
- **`dashboard-panels` full profile (`gs-full` vs `before`):** preserved worker runs match on
  49/52 scenarios bit-for-bit and differ on 3 counter-rate panels by ≤2.8e-16 relative (~1 ULP)
  with 0 structural/missing/extra diffs. Because no broad epsilon is added, strict full-profile
  compare exits 1 on those 3 counter-rate panels.

## Commits (`main..perf/integration-gzyw60if`)

- **Traces:** suite, perf change, 25.3 seed fix and report.
- **Integration fixes:** `span.*` filter, p95 mask, broad search scenario, report update and
  README counts.
- **Ingest:** suite and writer change, report link and gofmt.
- **Dashboard:** suite, panel query, live refresh and report.

`Co-Authored-By` trailers were removed from the workers' commits on this branch, per the
repository owner's commit rules. Hashes are listed by `git log --oneline main..HEAD`.

## Remaining risks

- Selective trace text search is about 11 ms slower on 26.10, measured and accepted.
- Counter-rate dashboard values can change by about 1 ULP (≤2.8e-16 relative on 3/52 full-run
  panels), because summation order is not fixed (it already wasn't). Strict bit-exact full-run
  comparison exits 1 on those 3 panels by design; no broad epsilon was added.
- Trace bench runs recorded before the p95 mask change aren't comparable for p95 values in
  buckets of 8,192 spans or fewer. Record new baselines before comparing.
- The `fx list condition span attr` bench fixture now returns its trace instead of the old
  `ILLEGAL_AGGREGATION` error (`56f65dc`), so strict compare against unmodified `main`
  (`before-fx-main`) exits 1 on that single fixture by design (52/53 identical, 0 missing/extra),
  while strict compare against `main` + `56f65dc` (`before-fx-spanfix`) exits 0 (53/53 identical).
- The ingest batching gain needs the consumer reprovisioned. A brief deadlock window exists
  while old and new writers overlap during a rolling deploy.
- The metrics page still reruns its parent layout loads on every live tick.
