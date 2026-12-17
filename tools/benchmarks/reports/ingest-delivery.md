# Telemetry Writer Delivery — Curated Report

Baseline `before-r2` is the writer at commit `4a835e6`, built with the current harness
(`pnpm bench:run ingest-delivery --label before-r2 --ingest-ref 4a835e6`); candidate
`after-v4` is bounded concurrent delivery (3 slots, default `POSTGRES_MAX_CONNS=4`)
with one PostgreSQL transaction per batch of already-queued envelopes and one
ClickHouse insert per receipt chunk. Both ran back to back on one machine (Intel Core
Ultra 9 275HX, 24 CPUs) against disposable containers. Generated runs stay in the
gitignored `runs/ingest-delivery/`; reproduce with:

```bash
pnpm bench:run ingest-delivery --label before-r2 --ingest-ref 4a835e6
pnpm bench:run ingest-delivery --label after-v4 --compare before-r2
pnpm bench:compare ingest-delivery before-r2 after-v4
```

An earlier candidate merged several receipts into one ClickHouse insert and cut
parts per scenario, but its dedup token depended on batch membership, so an insert
that timed out and completed after a regrouped retry stored rows twice. It was
rejected. ClickHouse parts are now identical to the baseline; the gain comes from
concurrency and batched PostgreSQL accounting.

Go go1.26.8, ClickHouse 25.6.13.41 (HTTP), postgres:16-alpine (maxConns=4), nats:2.12.15-alpine (JetStream file storage, `sync_interval: always`), profile `full`.

Strict exact state comparison (ClickHouse row counts & sorted ID SHA-256 digests, `trace_metrics_1m`, `organization_usage`, `telemetry_delivery_receipt`, `app.*_first_received_at`, zero stream residue): 7 scenarios, mismatched: none, missing: 0, extra: 0.

| Scenario                        | env/s b→a           | rows/s b→a       | elapsed ms b→a | a2q p50→p95 ms (b vs a)     | CH queries b→a | CH parts b→a | PG deadlocks/errs b→a |
| ------------------------------- | ------------------- | ---------------- | -------------- | --------------------------- | -------------- | ------------ | --------------------- |
| multi_app_same_org_mixed        | 119.5→398 (3.33×)   | 925.9→3084.8     | 2008.8→602.9   | 1013.7/1910.6 → 357.7/594.8 | 728→542        | 240→240      | 0/0→0/0               |
| multi_org_large_mixed           | 14.9→36.9 (2.48×)   | 44736.7→110685.3 | 1609.4→650.5   | 856.7/1510.8 → 335.4/579.3  | 224→176        | 72→72        | 0/0→0/0               |
| multi_org_tiny_mixed            | 106.3→339.5 (3.19×) | 1063.1→3394.8    | 3010.1→942.6   | 1526.4/2857.9 → 533.6/929.1 | 968→708        | 320→320      | 0/0→0/0               |
| same_app_first_burst_contention | 134.8→328.6 (2.44×) | 673.8→1643.1     | 237.4→97.4     | 116.8/208.5 → 65.8/72.7     | 104→75         | 32→32        | 0/0→0/0               |
| same_app_large_logs             | 10.6→28.6 (2.70×)   | 52990.5→142785.1 | 1887.1→700.4   | 1016.5/1876.8 → 402.2/698.7 | 308→228        | 100→100      | 0/0→0/0               |
| same_app_tiny_logs              | 153.4→484.1 (3.16×) | 767→2420.4       | 1303.8→413.2   | 650.5/1240.2 → 276.1/371.8  | 602→417        | 200→200      | 0/0→0/0               |
| steady_stream_lag               | 98.6→119.8 (1.22×)  | 1971.5→2396.3    | 2434.7→2003.1  | 253.8/429 → 32.5/41.8       | 728→699        | 240→240      | 0/0→0/0               |
