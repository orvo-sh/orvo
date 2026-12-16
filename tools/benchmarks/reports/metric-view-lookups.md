# `getMetricView` Definition Lookups — Curated Report

Initial lookup-deduplication evidence captured prior to commit `1c159c8` (raw JSON/output snapshots are preserved in commit `1c159c8` and importable via `pnpm bench import-baseline --commit 1c159c8 --suite metric-view-lookups`).

Environment: ClickHouse `26.10.4.207` (disposable testcontainer), Node `v22.23.2`, warmup 5 rounds, 30 samples per scenario (round-robin), wall-clock latency of `MetricsService.getMetricsExplorer` in ms. Bench app: `345,600` rows per metric over 2 days, querying the last hour.

Strict full-response comparison: 26 scenarios, mismatched: none.

| Scenario                                         | ok    | queries b→a | def lookups b→a | median b→a (ms) | Δ median | p95 b→a (ms)    |
| ------------------------------------------------ | ----- | ----------- | --------------- | --------------- | -------- | --------------- |
| fixture gauge avg by service                     | yes   | 6→4         | 3→1             | 20.71→16.243    | -21.6%   | 23.589→17.977   |
| fixture gauge current                            | yes   | 6→4         | 3→1             | 23.396→18.132   | -22.5%   | 26.888→21.228   |
| fixture cumulative counter rate_per_min          | yes   | 6→4         | 3→1             | 27.41→21.789    | -20.5%   | 30.524→28.577   |
| fixture cumulative counter total                 | yes   | 6→4         | 3→1             | 23.668→18.851   | -20.4%   | 28.649→23.535   |
| fixture delta counter increase                   | yes   | 6→4         | 3→1             | 26.939→21.752   | -19.3%   | 29.805→27.763   |
| fixture delta histogram p95                      | yes   | 6→4         | 3→1             | 28.267→23.646   | -16.3%   | 34.691→26.483   |
| fixture cumulative histogram avg                 | yes   | 6→4         | 3→1             | 28.488→24.118   | -15.3%   | 34.824→27.95    |
| fixture container gauge with entityKinds         | yes   | 6→4         | 3→1             | 20.91→16.182    | -22.6%   | 24.135→21.319   |
| fixture derived `$request.count` total           | yes   | 3→3         | 0→0             | 9.726→9.795     | 0.7%     | 12.5→12.338     |
| fixture derived `$request.duration` p95          | yes   | 3→3         | 0→0             | 9.604→9.652     | 0.5%     | 10.948→10.369   |
| fixture derived `$request.error_rate` avg        | yes   | 3→3         | 0→0             | 9.63→9.76       | 1.3%     | 11.09→11.779    |
| fixture service filter                           | yes   | 6→4         | 3→1             | 21.128→16.354   | -22.6%   | 23.278→19.96    |
| invalid aggregation (gauge increase)             | error | 3→1         | 3→1             | 9.367→4.968     | -47.0%   | 10.837→5.485    |
| invalid aggregation (derived)                    | error | 0→0         | 0→0             | 0.246→0.193     | -21.5%   | 0.315→0.32      |
| missing metric                                   | error | 1→1         | 1→1             | 4.965→4.805     | -3.2%    | 6.121→6.509     |
| unknown `$-prefixed` metric                      | error | 0→0         | 0→0             | 0.157→0.149     | -5.1%    | 0.215→0.236     |
| conflicting definition                           | error | 1→1         | 1→1             | 4.87→4.731      | -2.9%    | 6.278→5.687     |
| empty result (defined, no rows in window)        | yes   | 6→4         | 3→1             | 20.599→15.238   | -26.0%   | 23.126→16.972   |
| empty result (service filter excludes all)       | yes   | 6→4         | 3→1             | 19.077→13.952   | -26.9%   | 22.726→16.266   |
| app isolation: other app sees own value          | yes   | 6→4         | 3→1             | 20.428→15.777   | -22.8%   | 23.053→17.6     |
| app isolation: metric only in other app          | error | 1→1         | 1→1             | 5.03→5.215      | 3.7%     | 6.107→6.372     |
| app isolation: derived in other app              | yes   | 3→3         | 0→0             | 8.817→8.853     | 0.4%     | 10.865→10.672   |
| bench gauge avg by service (1h of 2d)            | yes   | 6→4         | 3→1             | 81.523→46.549   | -42.9%   | 91.116→50.294   |
| bench counter rate_per_min (1h of 2d)            | yes   | 6→4         | 3→1             | 173.633→137.421 | -20.9%   | 188.671→153.857 |
| bench histogram p95 (1h of 2d)                   | yes   | 6→4         | 3→1             | 205.003→170.768 | -16.7%   | 219.956→187.726 |
| bench derived `$request.duration` p95 (1h of 2d) | yes   | 3→3         | 0→0             | 10.972→11.38    | 3.7%     | 12.743→12.925   |

## Re-running

```bash
pnpm bench import-baseline --commit 1c159c8 --suite metric-view-lookups
pnpm bench:run metric-view-lookups --profile full --label after --compare before
pnpm bench:compare metric-view-lookups before after
```
