# `@orvo/benchmarks`

Standalone TypeScript benchmark CLI for Orvo server workloads. Uses disposable
testcontainers ClickHouse instances only (never reads `CLICKHOUSE_URL` or
connects to user/production databases), applies migrations from
`packages/clickhouse/migrations`, and stops containers cleanly on completion,
error, or `SIGINT`/`SIGTERM`.

Generated runs, raw outputs, and comparisons are written to gitignored
`tools/benchmarks/runs/<suite>/` by default. Curated benchmark reports live in
`tools/benchmarks/reports/`.

## Quick start

Run from the repository root:

```bash
# Show CLI help and flags
pnpm bench -- --help

# List available suites and profiles
pnpm bench:list

# Import preserved historical baselines from Git commit 1c159c8 into runs/
pnpm bench import-baseline

# Fast exact verification (738 adversarial fixture cases, no 24M-row seed)
pnpm bench:run metric-history --profile fixtures --label verify --compare before-fx

# Smoke performance run (26 getMetricView scenarios across fixtures + 2-day bench app)
pnpm bench:run metric-view-lookups --profile smoke --label smoke --compare before

# Full hardened metric-history run (751 exact cases + 12 perf scenarios + conc 8)
pnpm bench:run metric-history --profile full --label candidate \
  --compare before-rerun --compare-fixtures before-fx

# ClickHouse 25.3 fallback verification (738 fixtures)
pnpm bench:run metric-history --profile fixtures --label verify-253 \
  --image clickhouse/clickhouse-server:25.3 --compare before-253

# Ingest writer: baseline built from HEAD with the current harness, then the
# working tree, with exact end-state comparison
pnpm bench:run ingest-delivery --label before --ingest-ref HEAD
pnpm bench:run ingest-delivery --label candidate --compare before

# Dashboard panels: strict bit-exact check of all 52 responses against a saved baseline
pnpm bench:run dashboard-panels --profile full --label candidate --compare before

# Compare two saved runs strictly and generate a Markdown summary
pnpm bench:compare metric-history before-rerun v7-final-nocache --fixtures before-fx
```

## Suites

| Suite                 | Purpose                                                                                                     | Profiles                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `metric-history`      | Cumulative counter & histogram history queries (751 exact cases + 12 perf scenarios + concurrency 8)        | `full` (default), `smoke`, `fixtures`, `check`, `perf` |
| `metric-definitions`  | Definition lookup SQL variants across 12M retained rows (7 cases × 2 variants)                              | `full` (default), `smoke`                              |
| `metric-view-lookups` | `MetricsService.getMetricsExplorer` lookup counts and latency (26 fixture + 2-day bench scenarios)          | `full` (default), `smoke`                              |
| `traces`              | `TracesService` list pages (sorts, filters, deep cursors) and charts (77 exact + 24 perf scenarios)         | `full` (default), `smoke`, `fixtures`                  |
| `ingest-delivery`     | Go telemetry-writer throughput, accepted-to-queryable delay, and exact PG/CH/NATS end state                 | `full` (default), `smoke`                              |
| `dashboard-panels`    | Dashboard `getPanelData` across traces/logs/metrics (38 exact fixtures + 14 perf scenarios + concurrency 8) | `full` (default), `smoke`, `fixtures`                  |

## Controls & correctness guarantees

- **Safe labels & overwrite protection**: when `--label` is omitted, a unique
  UTC timestamped label (`run-YYYYMMDD-HHMMSS-<hex>`) is generated. All labels
  and baseline references must match `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$` without
  `..`. Existing run labels refuse to overwrite unless `--overwrite` is passed;
  self-comparison (`--label` equal to `--compare` or `--compare-fixtures`) is
  always rejected even with `--overwrite`. Missing `--compare` baselines and
  zero-match `--only` filters fail before starting Docker.
- **Provenance metadata**: every `<label>.json` records lightweight
  `provenance` (`timestamp`, `gitCommit`, boolean `gitDirty`, `node`,
  `platform`, `arch`, `cpuModel`, `cpuCount`, configured `clickhouseImage`, and
  actual `clickhouseVersion`) without logging environment secrets or diffs.
- **Container lifecycle**: disposable ClickHouse containers are guarded across
  startup and `SIGINT`/`SIGTERM`; normal cleanup failures are logged and exit
  non-zero rather than being silently hidden.
- **Hardened defaults**: moving warm windows (`+1.013s` shift per sample) and
  `use_query_condition_cache = 0` are enabled by default. Use `--fixed-warm` or
  `--allow-condition-cache` only when intentionally reproducing legacy runs.
- **Strict exact comparison**: `run --compare` and `compare` check exact
  canonical JSON equality (`mismatched`, `missing`, and `extra` keys all fail
  with exit code `1`). Only unordered ClickHouse `GROUP BY` series/facet
  ordering is canonicalized. Arbitrary top-8 ties in `buildSeries()` are **not**
  auto-normalized; any tie-break change surfaces as a mismatch for manual
  investigation.
- **Zero-failure throughput**: every failed request during warm, cold, or
  concurrent runs is counted in `performanceFailures`, excluded from
  `successfulRequestsPerSecond`, and causes a non-zero exit.
- **Historical baseline provenance**: raw JSON and output snapshots from commit
  `1c159c8` are not stored in the tracked tree. Run `pnpm bench import-baseline`
  (or `--commit <sha>`) to extract them from git history into
  `tools/benchmarks/runs/`. Note that `metric-history`'s `before-rerun` and
  `before-moving` baselines were recorded on `baseline/metric-query.before.ts.txt`
  (single-request definition reuse), not raw parent `HEAD` (which performed
  duplicate definition lookups).

## Reports

- [Metric history report](reports/metric-history.md)
- [Metric view lookups report](reports/metric-view-lookups.md)
- [Traces list and charts report](reports/traces.md)
- [Telemetry writer delivery report](reports/ingest-delivery.md)
- [Dashboard panels and metrics live refresh report](reports/dashboard-panels.md)
- [Next optimizations: consolidated integration report](reports/next-optimizations.md)

## Directory layout

- `src/cli.ts`: CLI entry point and argument validation.
- `src/runtime/`: Disposable ClickHouse lifecycle + migrations (`clickhouse.ts`),
  silent/verbose logger (`logger.ts`), stats and strict comparator (`metrics.ts`).
- `src/suites/`: Suite implementations (`metric-history.ts`,
  `metric-definitions.ts`, `metric-view-lookups.ts`, `traces.ts`) and registry
  (`index.ts`).
- `src/report.ts`: Markdown comparison report generator.
- `src/import-baseline.ts`: Git-based importer for preserved `1c159c8` baselines.
- `reports/`: Tracked curated Markdown reports.
- `runs/`: Gitignored directory for local runs, outputs, comparisons, and archived raw data.
