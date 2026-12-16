# Metric history queries: before-rerun vs v7-final-nocache

ClickHouse 26.10.4.207 (disposable testcontainer), Node v22.23.2. 24635038 rows in metrics_raw (152.23 MiB compressed). Warm: 2 warmup + 7 samples; cold: 3 samples after dropping ClickHouse mark/uncompressed/query-condition/page caches (OS page cache stays warm). Server metrics are the per-request sum over all queries from system.query_log (median request); memory is the largest single query.

Full-response comparison: 751 scenarios (adversarial fixtures + large history), mismatched: none. Baselines: before-rerun + before-fx (fixtures).

| Scenario | queries | warm median ms | cold median ms | read rows | read MB | peak query MB |
| --- | --- | --- | --- | --- | --- | --- |
| counter rate_per_min by service 15m (14d history) | 4→4 | 4694.6→84.2 (55.8×) | 5006.8→81.1 | 18.19M→0.04M | 3646→9 | 2029→11 |
| counter rate_per_min by service 60m (14d history) | 4→4 | 4878.5→100 (48.8×) | 5622.8→111 | 18.21M→0.09M | 3647→18 | 1770→18 |
| counter rate_per_min by service 1440m (14d history) | 4→4 | 4899.3→222 (22.1×) | 4989.7→267.6 | 18.62M→1.32M | 3654→253 | 1770→291 |
| counter increase mid-history 60m (7d before end) | 4→4 | 1864.1→90.9 (20.5×) | 1699.2→98.7 | 12.17M→0.13M | 1927→23 | 1054→22 |
| alert-style queryMetric counter 5m | 2→3 | 2427→72.8 (33.3×) | 2333.1→71.7 | 12.14M→0.04M | 1927→10 | 1937→7 |
| churn counter increase 60m (40 new series) | 4→4 | 1720.4→118.2 (14.6×) | 1706→114.4 | 9.10M→0.26M | 1817→66 | 1129→20 |
| gappy counter increase 60m (5 series 10d gap) | 4→4 | 1838.7→205.6 (8.9×) | 1903.5→211.9 | 9.17M→2.57M | 1823→571 | 1065→62 |
| histogram p95 by service 60m (14d history) | 4→4 | 2189.5→87.8 (24.9×) | 2026.2→80.2 | 9.15M→0.04M | 2100→10 | 1283→15 |
| histogram avg 15m (14d history) | 4→4 | 2099.1→80.9 (25.9×) | 1935.1→73 | 9.14M→0.02M | 1961→5 | 1183→11 |
| high-cardinality counter 15m (6000 series, 2d) | 4→4 | 6759.6→126.4 (53.5×) | 5500.4→144.8 | 10.39M→0.13M | 2089→32 | 1175→17 |
| control gauge avg by service 60m | 4→3 | 130.1→21.9 (5.9×) | 130.7→21.6 | 6.16M→0.04M | 197→1 | 7→7 |
| control counter total 60m | 4→4 | 162→48.1 (3.4×) | 162→47.5 | 6.16M→0.07M | 220→13 | 17→21 |

## Definition lookup variants (results/definition.json)

| Lookup | server ms | read rows |
| --- | --- | --- |
| hist|conflict.monotonic|current | 5 | 8193 |
| hist|conflict.monotonic|grouped | 4 | 8193 |
| hist|conflict.unit|current | 104 | 3000002 |
| hist|conflict.unit|grouped | 45 | 3000002 |
| hist|hist.counter|current | 150 | 6087415 |
| hist|hist.counter|grouped | 67 | 6087415 |
| hist|hist.gauge|current | 111 | 3038835 |
| hist|hist.gauge|grouped | 39 | 3038835 |
| hist|missing|current | 3 | 0 |
| hist|missing|grouped | 3 | 0 |
| other|hist.counter|current | 3 | 3 |
| other|hist.counter|grouped | 3 | 3 |
| other|hist.gauge|current | 3 | 0 |
| other|hist.gauge|grouped | 2 | 0 |
