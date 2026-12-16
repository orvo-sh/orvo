// Before/after benchmark for cumulative counter and histogram metric queries
// over long retained history (apps/app/src/lib/server/services/metrics/metric-query.ts).
//
// Run from apps/app:
//   BENCH_LABEL=before pnpm exec vitest run --config bench/metric-history/vitest.config.ts
//   BENCH_LABEL=after  pnpm exec vitest run --config bench/metric-history/vitest.config.ts
//   node bench/metric-history/compare.mjs before after > bench/metric-history/results/comparison.md
//
// Disposable testcontainers ClickHouse only. Seeds (1) small adversarial
// fixtures whose exact responses are compared across builds and (2) a large
// 14-day retained history queried over short windows. Performance numbers come
// from wall-clock latency at the service entry point plus system.query_log
// (read_rows, read_bytes, memory_usage) for every query a request issues.
import { AsyncLocalStorage } from "node:async_hooks";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";

import { MetricsService } from "$lib/server/services/metrics";
import { queryMetric } from "$lib/server/services/metrics/metric-query";
import type { ClickHouse } from "@repo/clickhouse";
import {
  applyClickHouseMigrations,
  getClickHouseTestClient,
  startClickHouseContainer,
  stopClickHouseContainer,
} from "../../tests/helpers/clickhouse";
import { createTestLogger } from "../../tests/helpers/logger";

const label = process.env.BENCH_LABEL ?? "run";
const compareTo = process.env.BENCH_COMPARE ?? "before-rerun";
const warmup = Number(process.env.BENCH_WARMUP ?? 2);
const samples = Number(process.env.BENCH_SAMPLES ?? 7);
const coldSamples = Number(process.env.BENCH_COLD ?? 3);
const only = process.env.BENCH_ONLY; // substring filter for perf scenarios
const skipPerf = process.env.BENCH_SKIP_PERF === "1";
// Perf-only runs (no correctness pass), e.g. to re-measure the original code.
const skipCheck = process.env.BENCH_SKIP_CHECK === "1";
// Warm samples shift the window by about a second each, like real traffic,
// so ClickHouse's query condition cache cannot replay identical filters.
// BENCH_FIXED_WARM=1 repeats the identical request instead.
const fixedWarm = process.env.BENCH_FIXED_WARM === "1";
const concurrency = Number(process.env.BENCH_CONCURRENCY ?? 8);
const concurrencyRounds = Number(process.env.BENCH_CONCURRENCY_ROUNDS ?? 3);
// Debugging aids: only seed fixtures / only run matching correctness scenarios and print their SQL.
const fixturesOnly = process.env.BENCH_FIXTURES_ONLY === "1";
const debug = process.env.BENCH_DEBUG;
// BENCH_IMAGE runs against another ClickHouse version (e.g. one without shared query snapshots).
const outDir = fileURLToPath(new URL("./results/", import.meta.url));

let container: Awaited<ReturnType<typeof startClickHouseContainer>>;
let client: ClickHouse;
// Per-request tag and query count, safe under concurrent requests.
const requestContext = new AsyncLocalStorage<{ tag: string; calls: number }>();
let tagged: ClickHouse;

// ---------------------------------------------------------------- fixtures
const W = { start: "2026-12-01T10:00:00.000Z", end: "2026-12-01T11:00:00.000Z" };
const S0 = "2026-10-01 00:00:00.000";
const at = (value: string) => (value.length <= 12 ? `2026-12-01 ${value}` : value);

type Row = Record<string, unknown>;
const base = (app: string, metric: string, type: string, extra: Row = {}): Row => ({
  app_id: app,
  received_at: "2026-12-01 00:00:00",
  expires_at: "2036-01-01 00:00:00",
  metric_name: metric,
  metric_type: type,
  metric_unit: "1",
  description: `adv ${metric}`,
  service_name: "api",
  deployment_environment: "production",
  scope_name: "adv",
  scope_version: "1",
  resource_attributes: { host: "h1" },
  flags: 0,
  start_time: S0,
  ...extra,
});

let fixtureId = 0;
const counterRows = (app: string, metric: string, scale = 1): Row[] => {
  const point = (series: string, time: string, value: number, extra: Row = {}) => ({
    ...base(app, metric, "sum", { is_monotonic: true, aggregation_temporality: "cumulative" }),
    id: `fx-${fixtureId++}`,
    attributes: { s: series },
    time: at(time),
    value_double: value * scale,
    ...extra,
  });
  return [
    // a: steady predecessor, boundary point, last ms, excluded end point
    point("a", "09:50:00.000", 100),
    point("a", "10:00:00.000", 110),
    point("a", "10:30:00.000", 130),
    point("a", "10:59:59.999", 131),
    point("a", "11:00:00.000", 500),
    point("a", "12:00:00.000", 900),
    // b: predecessor 26 days before the window
    point("b", "2026-11-05 00:00:00.000", 50),
    point("b", "10:20:00.000", 70),
    // c: deep predecessor, reset (value drop)
    point("c", "2026-11-05 00:00:00.000", 50),
    point("c", "10:20:00.000", 30),
    // d: deep predecessor with a different start_time (process restart in window)
    point("d", "2026-11-10 00:00:00.000", 500),
    point("d", "10:10:00.000", 5, { start_time: at("10:05:00.000") }),
    // e: brand-new series, start inside window
    point("e", "10:10:00.000", 7, { start_time: at("10:01:00.000") }),
    point("e", "10:40:00.000", 9, { start_time: at("10:01:00.000") }),
    // f: no history, start before window: first point is unknown
    point("f", "10:10:00.000", 20),
    point("f", "10:40:00.000", 26),
    // g: predecessor whose start_time is after its own time and inside the window
    point("g", "09:00:00.000", 40, { start_time: at("10:10:00.000") }),
    point("g", "10:15:00.000", 45, { start_time: at("10:10:00.000") }),
    // g2: same as g but the matching-start predecessor is weeks old
    point("g2", "2026-11-15 00:00:00.000", 40, { start_time: at("10:10:00.000") }),
    point("g2", "2026-11-16 00:00:00.000", 41),
    point("g2", "10:15:00.000", 45, { start_time: at("10:10:00.000") }),
    // g3: weeks-old point shares the start_time but a later old point does not
    point("g3", "2026-11-15 00:00:00.000", 40, { start_time: at("10:10:00.000"), service_name: "restart" }),
    point("g3", "2026-11-16 00:00:00.000", 43, { start_time: at("10:10:00.000"), service_name: "restart" }),
    point("g3", "10:15:00.000", 45, { start_time: at("10:10:00.000"), service_name: "restart" }),
    // h: temporality switch around the boundary
    point("h", "09:55:00.000", 10),
    point("h", "10:05:00.000", 3, { aggregation_temporality: "delta" }),
    point("h", "10:10:00.000", 15),
    // i: only before the window
    point("i", "09:00:00.000", 1),
    // j: predecessor one millisecond before the window
    point("j", "09:59:59.999", 10),
    point("j", "10:00:00.000", 12),
    // k: newest earlier row has flags=1 (excluded), real predecessor is deep
    point("k", "2026-11-08 00:00:00.000", 100),
    point("k", "09:58:00.000", 900, { flags: 1 }),
    point("k", "10:10:00.000", 130),
    // l: same series written with different map key order
    point("l", "09:50:00.000", 1, { resource_attributes: { a: "1", b: "2" } }),
    point("l", "10:10:00.000", 4, { resource_attributes: { b: "2", a: "1" } }),
    // m: same attributes as a, different scope_version, no history
    point("a", "10:10:00.000", 3, { scope_version: "2" }),
    point("a", "10:50:00.000", 8, { scope_version: "2" }),
    // n: other service/environment with deep predecessor
    point("n", "2026-11-03 00:00:00.000", 5, { service_name: "worker", deployment_environment: "staging" }),
    point("n", "10:30:00.000", 8, { service_name: "worker", deployment_environment: "staging" }),
    // o: unchanged value
    point("o", "09:50:00.000", 5),
    point("o", "10:10:00.000", 5),
    // p: environment only from resource attribute, deep predecessor
    point("p", "2026-11-12 00:00:00.000", 1, { deployment_environment: "", resource_attributes: { "deployment.environment.name": "edge" } }),
    point("p", "10:45:00.000", 11, { deployment_environment: "", resource_attributes: { "deployment.environment.name": "edge" } }),
    // q: delta-only series
    point("q", "10:05:00.000", 2, { aggregation_temporality: "delta" }),
    point("q", "10:25:00.000", 4, { aggregation_temporality: "delta" }),
    // r: duplicate identical point (same time/start/value)
    point("r", "09:30:00.000", 2),
    point("r", "10:30:00.000", 6),
    point("r", "10:30:00.000", 6),
    // t: predecessor exactly at window start of the narrow window
    point("t", "10:19:59.000", 3),
    point("t", "10:20:00.000", 5),
    point("t", "10:29:59.999", 8),
    // u: worker series that disappears and reappears with no older row in its service
    point("u", "10:35:00.000", 4, { service_name: "batch" }),
    point("u", "10:55:00.000", 9, { service_name: "batch" }),
    // z: long-running series every 30 minutes for a month with a reset mid-month
    ...Array.from({ length: 31 * 48 }, (_, index) => {
      const time = new Date(Date.parse("2026-11-01T00:00:00.000Z") + index * 1_800_000);
      const reset = time >= new Date("2026-11-20T10:30:00.000Z");
      return point("z", time.toISOString().replace("T", " ").replace("Z", ""), reset ? index - 900 : index * 3, reset ? { start_time: "2026-11-20 10:29:00.000" } : {});
    }),
  ];
};

const histogramRows = (app: string, metric: string, scale = 1): Row[] => {
  const point = (series: string, time: string, count: number, buckets: number[], extra: Row = {}) => ({
    ...base(app, metric, "histogram", { aggregation_temporality: "cumulative" }),
    id: `fx-${fixtureId++}`,
    attributes: { s: series },
    time: at(time),
    histogram_count: count * scale,
    histogram_sum: count * 10.5 * scale,
    histogram_bucket_counts: buckets.map((value) => value * scale),
    histogram_explicit_bounds: [10, 100],
    ...extra,
  });
  return [
    point("ha", "09:50:00.000", 10, [2, 5, 3]),
    point("ha", "10:10:00.000", 16, [3, 8, 5]),
    point("ha", "10:40:00.000", 20, [4, 10, 6]),
    point("ha", "11:00:00.000", 99, [33, 33, 33]),
    point("hb", "2026-11-05 00:00:00.000", 4, [1, 2, 1]),
    point("hb", "10:20:00.000", 10, [2, 5, 3]),
    point("hd", "09:50:00.000", 10, [2, 5, 3]),
    point("hd", "10:10:00.000", 3, [1, 1, 1]),
    point("he", "10:10:00.000", 5, [1, 3, 1], { start_time: at("10:05:00.000") }),
    point("hf", "10:10:00.000", 5, [1, 3, 1]),
    point("hf", "10:40:00.000", 9, [2, 5, 2]),
    point("hg", "10:10:00.000", 2, [1, 1, 0], { aggregation_temporality: "delta" }),
    point("hg", "10:20:00.000", 4, [1, 2, 1], { aggregation_temporality: "delta" }),
    point("hh", "2026-11-08 00:00:00.000", 6, [1, 4, 1]),
    point("hh", "09:58:00.000", 60, [10, 40, 10], { flags: 1 }),
    point("hh", "10:10:00.000", 9, [2, 5, 2]),
    point("hs", "2026-11-03 00:00:00.000", 2, [1, 1, 0], { service_name: "worker", deployment_environment: "staging" }),
    point("hs", "10:30:00.000", 7, [2, 3, 2], { service_name: "worker", deployment_environment: "staging" }),
    point("hx", "09:00:00.000", 4, [1, 2, 1], { start_time: at("10:10:00.000") }),
    point("hx", "10:15:00.000", 8, [2, 4, 2], { start_time: at("10:10:00.000") }),
    point("hx2", "2026-11-15 00:00:00.000", 4, [1, 2, 1], { start_time: at("10:10:00.000"), service_name: "restart" }),
    point("hx2", "10:15:00.000", 8, [2, 4, 2], { start_time: at("10:10:00.000"), service_name: "restart" }),
    point("hz", "09:59:59.999", 1, [1, 0, 0]),
    point("hz", "10:00:00.000", 3, [1, 1, 1]),
  ];
};

const seedFixtures = async () => {
  const counters = counterRows("adv", "adv.counter");
  const histograms = histogramRows("adv", "adv.hist");
  // Same histogram plus one series whose bounds change between predecessor and window.
  const bounds = [
    ...histogramRows("adv", "adv.hist.bounds"),
    { ...histogramRows("adv", "adv.hist.bounds")[0], id: `fx-${fixtureId++}`, attributes: { s: "hc" }, time: at("09:50:00.000") },
    { ...histogramRows("adv", "adv.hist.bounds")[0], id: `fx-${fixtureId++}`, attributes: { s: "hc" }, time: at("10:10:00.000"), histogram_count: 12, histogram_bucket_counts: [2, 4, 4, 2], histogram_explicit_bounds: [10, 50, 100] },
  ];
  const other = [...counterRows("adv-other", "adv.counter", 1000), ...histogramRows("adv-other", "adv.hist", 1000)];
  const controls = [
    ...[1, 2, 3].map((index) => ({ ...base("adv", "adv.gauge", "gauge"), id: `fx-${fixtureId++}`, attributes: { s: "g" }, time: at(`10:${index}0:00.000`), value_double: index * 2.5 })),
    ...[1, 2].map((index) => ({ ...base("adv", "adv.updown", "sum", { is_monotonic: false, aggregation_temporality: "cumulative" }), id: `fx-${fixtureId++}`, attributes: { s: "u" }, time: at(`10:${index}0:00.000`), value_double: 10 - index })),
    { ...base("adv", "adv.conflict", "sum", { is_monotonic: true, aggregation_temporality: "cumulative" }), id: `fx-${fixtureId++}`, attributes: {}, time: at("10:10:00.000"), value_double: 1 },
    { ...base("adv", "adv.conflict", "sum", { is_monotonic: true, aggregation_temporality: "cumulative", metric_unit: "ms" }), id: `fx-${fixtureId++}`, attributes: {}, time: at("10:20:00.000"), value_double: 2 },
  ];
  // Insert in several parts so rows land in different parts before merge.
  for (const values of [counters, histograms, bounds, other, controls])
    await client.insert({ table: "metrics_raw", format: "JSONEachRow", values });
};

// ------------------------------------------------------------ large history
const HISTORY_END = "2026-12-01 00:00:00";
const seedHistory = async () => {
  const insert = (select: string) =>
    client.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, metric_name, metric_type, metric_unit, description, service_name, deployment_environment, resource_attributes, scope_name, scope_version, attributes, start_time, time, flags, value_double, aggregation_temporality, is_monotonic, histogram_count, histogram_sum, histogram_bucket_counts, histogram_explicit_bounds) ${select}`,
      clickhouse_settings: { max_partitions_per_insert_block: 1000 },
    });
  // series = number % cardinality; time steps every interval seconds back from HISTORY_END.
  const rows = (opts: { prefix: string; metric: string; type: string; series: number; interval: number; days: number; temporality: string; monotonic: boolean; value: string; histogram?: boolean; startTime?: string; timeOffset?: string; seriesOffset?: number }) => {
    const total = Math.floor((opts.days * 86_400) / opts.interval) * opts.series;
    const s = `(number % ${opts.series} + ${opts.seriesOffset ?? 0})`;
    const step = `intDiv(number, ${opts.series})`;
    return `SELECT concat('${opts.prefix}-', toString(number)), 'hist', toDateTime64('2026-11-01 00:00:00', 3), toDateTime64('2036-01-01 00:00:00', 3), '${opts.metric}', '${opts.type}', '1', 'history ${opts.metric}',
      concat('svc-', toString(${s} % 20)), if(${s} % 2 = 0, 'production', 'staging'),
      map('host.name', concat('host-', toString(${s} % 40)), 'service.instance.id', concat('inst-', toString(${s})), 'k8s.pod.name', concat('pod-', toString(${s}), '-abcdef')),
      'io.opentelemetry.bench', '1.2.3',
      map('http.route', concat('/route/', toString(${s} % 15)), 'http.method', 'GET', 'status', toString(200 + ${s} % 3)),
      ${opts.startTime ?? `toDateTime64('${HISTORY_END}', 3) - toIntervalSecond(${Math.round(opts.days * 86_400)})`},
      ${opts.timeOffset ?? `toDateTime64('${HISTORY_END}', 3) - toIntervalSecond((${step} + 1) * ${opts.interval})`},
      toUInt32(0), ${opts.histogram ? "NULL" : opts.value}, '${opts.temporality}', ${opts.monotonic},
      ${opts.histogram ? `toUInt64(${opts.value}) * 4, toFloat64(${opts.value}) * 42.5, [toUInt64(${opts.value}), toUInt64(${opts.value}) * 2, toUInt64(${opts.value})], [10., 100.]` : "NULL, NULL, CAST([] AS Array(UInt64)), CAST([] AS Array(Float64))"}
      FROM numbers(${total})`;
  };
  const counterValue = (series: number, interval: number, days: number) =>
    `toFloat64((${Math.floor((days * 86_400) / interval)} - intDiv(number, ${series})) * (1 + number % 3))`;
  // Steady cumulative counter: 300 series, every 60s, 14 days.
  await insert(rows({ prefix: "c", metric: "hist.counter", type: "sum", series: 300, interval: 60, days: 14, temporality: "cumulative", monotonic: true, value: counterValue(300, 60, 14) }));
  // Churn: 300 steady series every 120s + 40 new series (pods) started 30 minutes before the end.
  await insert(rows({ prefix: "ch", metric: "hist.churn", type: "sum", series: 300, interval: 120, days: 14, temporality: "cumulative", monotonic: true, value: counterValue(300, 120, 14) }));
  await insert(rows({ prefix: "chn", metric: "hist.churn", type: "sum", series: 40, interval: 120, days: 30 / 1440, temporality: "cumulative", monotonic: true, value: counterValue(40, 120, 30 / 1440), seriesOffset: 1000, startTime: `toDateTime64('${HISTORY_END}', 3) - toIntervalMinute(31)` }));
  // Gappy: 300 steady series every 120s + 5 series last seen 10 days ago that reappear in the last 30 minutes.
  await insert(rows({ prefix: "g", metric: "hist.gappy", type: "sum", series: 300, interval: 120, days: 14, temporality: "cumulative", monotonic: true, value: counterValue(300, 120, 14) }));
  await insert(rows({ prefix: "gold", metric: "hist.gappy", type: "sum", series: 5, interval: 120, days: 2, temporality: "cumulative", monotonic: true, value: counterValue(5, 120, 2), seriesOffset: 2000, startTime: `toDateTime64('${HISTORY_END}', 3) - toIntervalDay(12)`, timeOffset: `toDateTime64('${HISTORY_END}', 3) - toIntervalDay(10) - toIntervalSecond((intDiv(number, 5) + 1) * 120)` }));
  await insert(rows({ prefix: "gnew", metric: "hist.gappy", type: "sum", series: 5, interval: 120, days: 30 / 1440, temporality: "cumulative", monotonic: true, value: `toFloat64(100000 + number)`, seriesOffset: 2000, startTime: `toDateTime64('${HISTORY_END}', 3) - toIntervalDay(12)` }));
  // Cumulative histogram: 300 series every 120s, 14 days.
  await insert(rows({ prefix: "h", metric: "hist.hist", type: "histogram", series: 300, interval: 120, days: 14, temporality: "cumulative", monotonic: false, value: `(${Math.floor((14 * 86_400) / 120)} - intDiv(number, 300))`, histogram: true }));
  // High cardinality: 6000 series every 300s, 2 days.
  await insert(rows({ prefix: "k", metric: "hist.card", type: "sum", series: 6000, interval: 300, days: 2, temporality: "cumulative", monotonic: true, value: counterValue(6000, 300, 2) }));
  // Gauge control: 300 series every 60s, 14 days.
  await insert(rows({ prefix: "gg", metric: "hist.gauge", type: "gauge", series: 300, interval: 60, days: 14, temporality: "", monotonic: false, value: "toFloat64(number % 97) + 0.5" }));
  await client.command({ query: "OPTIMIZE TABLE metrics_raw FINAL", clickhouse_settings: { max_execution_time: 3600 } });
};

// --------------------------------------------------------------- scenarios
const ms = (iso: string) => Date.parse(iso);
const end = ms("2026-12-01T00:00:00.000Z");
const window = (minutes: number, endAt = end) => ({ start: new Date(endAt - minutes * 60_000), end: new Date(endAt) });
const toRange = (value: { start: Date; end: Date }) => ({ kind: "range" as const, start: value.start.toISOString(), end: value.end.toISOString() });

type Scenario = { name: string; appId: string; kind: "explorer" | "query"; input: Record<string, unknown> };

const correctness: Scenario[] = [];
{
  const windows = {
    main: { start: new Date(W.start), end: new Date(W.end) },
    narrow: { start: new Date("2026-12-01T10:20:00.000Z"), end: new Date("2026-12-01T10:30:00.000Z") },
    mid: { start: new Date("2026-11-20T10:00:00.000Z"), end: new Date("2026-11-20T11:30:00.000Z") },
    early: { start: new Date("2026-11-01T00:00:00.000Z"), end: new Date("2026-11-01T02:00:00.000Z") },
  };
  const metrics: [string, string[]][] = [
    ["adv.counter", ["increase", "rate_per_sec", "rate_per_min", "total"]],
    ["adv.hist", ["p50", "p95", "p99", "avg", "count"]],
    ["adv.hist.bounds", ["p95", "avg", "count"]],
  ];
  for (const app of ["adv", "adv-other"])
    for (const [metric, aggregations] of metrics)
      for (const aggregation of aggregations)
        for (const [windowName, range] of Object.entries(windows))
          for (const groupBy of ["none", "service", "environment", "metric"])
            for (const bucketCount of [1, 6]) {
              if (app === "adv-other" && metric === "adv.hist.bounds") continue;
              correctness.push({ name: `${app} ${metric} ${aggregation} ${windowName} ${groupBy} b${bucketCount}`, appId: app, kind: "query", input: { name: metric, aggregation, ...range, bucketCount, groupBy } });
            }
  const scoped: [string, Record<string, unknown>][] = [
    ["services worker", { scope: { services: { include: ["worker"], exclude: [] } } }],
    ["exclude api", { scope: { services: { include: [], exclude: ["api"] } } }],
    ["environment edge", { scope: { environments: { include: ["edge"], exclude: [] } } }],
    ["scope adv", { scope: { scopes: { include: ["adv"], exclude: [] } } }],
    ["attribute s in (b,k,l)", { attributes: { s: { include: ["b", "k", "l"], exclude: [] } } }],
    ["attribute s not in (a,b)", { attributes: { s: { include: [], exclude: ["a", "b"] } } }],
    ["resource host h1", { attributes: { host: { include: ["h1"], exclude: [] } } }],
  ];
  for (const [metric, aggregation] of [["adv.counter", "increase"], ["adv.hist", "count"], ["adv.hist", "p95"]])
    for (const [scopeName, extra] of scoped)
      for (const groupBy of ["none", "service"])
        correctness.push({ name: `adv ${metric} ${aggregation} ${scopeName} ${groupBy}`, appId: "adv", kind: "query", input: { name: metric, aggregation, ...windows.main, bucketCount: 6, groupBy, ...extra } });
  for (const [metric, aggregation] of [["adv.gauge", "avg"], ["adv.gauge", "current"], ["adv.updown", "max"], ["adv.counter", "avg"], ["adv.gauge", "increase"], ["adv.conflict", "increase"], ["adv.missing", "increase"], ["adv.hist", "increase"]])
    correctness.push({ name: `adv control ${metric} ${aggregation}`, appId: "adv", kind: "query", input: { name: metric, aggregation, ...windows.main, bucketCount: 6, groupBy: "service" } });
  for (const [metric, aggregation, groupBy] of [["adv.counter", "rate_per_min", "service"], ["adv.counter", "increase", "environment"], ["adv.hist", "p95", "service"], ["adv.hist", "avg", "none"], ["adv.hist.bounds", "p95", "none"], ["adv.conflict", "increase", "none"], ["adv.gauge", "avg", "none"], ["adv.counter", "avg", "none"]])
    for (const app of ["adv", "adv-other"])
      correctness.push({ name: `explorer ${app} ${metric} ${aggregation} ${groupBy}`, appId: app, kind: "explorer", input: { metricName: metric, aggregation, groupBy, time: toRange(windows.main), bucketCount: 12 } });
  // Large-history responses are compared exactly too.
  for (const [metric, aggregation] of [["hist.counter", "rate_per_min"], ["hist.churn", "increase"], ["hist.gappy", "increase"], ["hist.hist", "p95"], ["hist.hist", "avg"], ["hist.card", "rate_per_sec"]])
    for (const minutes of [15, 60])
      correctness.push({ name: `history ${metric} ${aggregation} ${minutes}m`, appId: "hist", kind: "explorer", input: { metricName: metric, aggregation, groupBy: "service", time: toRange(window(minutes)), bucketCount: 30 } });
  correctness.push({ name: "history hist.counter increase mid 60m", appId: "hist", kind: "explorer", input: { metricName: "hist.counter", aggregation: "increase", groupBy: "environment", time: toRange(window(60, ms("2026-11-24T00:00:00.000Z"))), bucketCount: 30 } });
}

const perf: Scenario[] = [
  ...[15, 60, 1440].map((minutes) => ({ name: `counter rate_per_min by service ${minutes}m (14d history)`, appId: "hist", kind: "explorer" as const, input: { metricName: "hist.counter", aggregation: "rate_per_min", groupBy: "service", time: toRange(window(minutes)), bucketCount: 60 } })),
  { name: "counter increase mid-history 60m (7d before end)", appId: "hist", kind: "explorer", input: { metricName: "hist.counter", aggregation: "increase", groupBy: "none", time: toRange(window(60, ms("2026-11-24T00:00:00.000Z"))), bucketCount: 60 } },
  { name: "alert-style queryMetric counter 5m", appId: "hist", kind: "query", input: { name: "hist.counter", aggregation: "increase", ...window(5), groupBy: "none" } },
  { name: "churn counter increase 60m (40 new series)", appId: "hist", kind: "explorer", input: { metricName: "hist.churn", aggregation: "increase", groupBy: "service", time: toRange(window(60)), bucketCount: 60 } },
  { name: "gappy counter increase 60m (5 series 10d gap)", appId: "hist", kind: "explorer", input: { metricName: "hist.gappy", aggregation: "increase", groupBy: "service", time: toRange(window(60)), bucketCount: 60 } },
  { name: "histogram p95 by service 60m (14d history)", appId: "hist", kind: "explorer", input: { metricName: "hist.hist", aggregation: "p95", groupBy: "service", time: toRange(window(60)), bucketCount: 60 } },
  { name: "histogram avg 15m (14d history)", appId: "hist", kind: "explorer", input: { metricName: "hist.hist", aggregation: "avg", groupBy: "none", time: toRange(window(15)), bucketCount: 60 } },
  { name: "high-cardinality counter 15m (6000 series, 2d)", appId: "hist", kind: "explorer", input: { metricName: "hist.card", aggregation: "rate_per_sec", groupBy: "none", time: toRange(window(15)), bucketCount: 60 } },
  { name: "control gauge avg by service 60m", appId: "hist", kind: "explorer", input: { metricName: "hist.gauge", aggregation: "avg", groupBy: "service", time: toRange(window(60)), bucketCount: 60 } },
  { name: "control counter total 60m", appId: "hist", kind: "explorer", input: { metricName: "hist.counter", aggregation: "total", groupBy: "service", time: toRange(window(60)), bucketCount: 60 } },
].filter((scenario) => !only || scenario.name.includes(only));

// Scenarios also measured under concurrent load.
const throughputScenarios = ["counter rate_per_min by service 60m", "histogram p95 by service 60m", "control gauge avg by service 60m", "alert-style queryMetric counter 5m"];

// ----------------------------------------------------------------- harness
const service = () => new MetricsService(tagged, createTestLogger() as never);

// Moves the requested window by offsetMs (perf samples only).
const shift = (scenario: Scenario, offsetMs: number): Scenario => {
  if (!offsetMs) return scenario;
  const move = (value: string | Date) => new Date(new Date(value).getTime() + offsetMs);
  const input = { ...scenario.input } as Record<string, unknown> & { time?: { kind: "range"; start: string; end: string }; start?: Date; end?: Date };
  if (input.time) input.time = { ...input.time, start: move(input.time.start).toISOString(), end: move(input.time.end).toISOString() };
  if (input.start && input.end) Object.assign(input, { start: move(input.start), end: move(input.end) });
  return { ...scenario, input };
};

const run = (scenario: Scenario, requestTag: string) => {
  const context = { tag: requestTag, calls: 0 };
  return requestContext.run(context, async () => {
  const startedAt = performance.now();
  let result: unknown;
  try {
    if (scenario.kind === "explorer")
      result = await service().getMetricsExplorer({ sampleLimit: 50, ...scenario.input } as never, { appId: scenario.appId });
    else {
      const rows = await queryMetric(tagged, { appId: scenario.appId, ...scenario.input } as never);
      result = [...rows].sort((a, b) => a.bucket_index - b.bucket_index || a.group_key.localeCompare(b.group_key));
    }
  } catch (error) {
    result = { thrown: (error as Error).message };
  }
  return { result, ms: performance.now() - startedAt, queries: context.calls, failed: !!result && typeof result === "object" && ("thrown" in result || ("success" in result && result.success === false)) };
  });
};

// Only ordering that comes from unordered ClickHouse GROUP BY output is normalized.
const canonical = (value: unknown): unknown => {
  if (!value || typeof value !== "object") return value;
  const result = structuredClone(value) as { data?: { series?: { name: string }[]; facets?: Record<string, { value: string }[]> } };
  result.data?.series?.sort((a, b) => a.name.localeCompare(b.name));
  for (const key of ["services", "environments"]) result.data?.facets?.[key]?.sort((a, b) => a.value.localeCompare(b.value));
  return result;
};

const stats = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return { n: values.length, median: +pick(0.5).toFixed(1), p95: +pick(0.95).toFixed(1), min: +sorted[0].toFixed(1), max: +sorted.at(-1)!.toFixed(1) };
};

const dropCaches = async () => {
  for (const query of ["SYSTEM DROP MARK CACHE", "SYSTEM DROP UNCOMPRESSED CACHE", "SYSTEM DROP QUERY CONDITION CACHE", "SYSTEM DROP PRIMARY INDEX CACHE", "SYSTEM DROP QUERY CACHE", "SYSTEM DROP PAGE CACHE"])
    await client.command({ query }).catch(() => undefined);
};

beforeAll(async () => {
  container = await startClickHouseContainer(process.env.BENCH_IMAGE);
  client = getClickHouseTestClient(container);
  await applyClickHouseMigrations(client);
  const seedStart = performance.now();
  await seedFixtures();
  if (!fixturesOnly) await seedHistory();
  console.log(`seeded in ${((performance.now() - seedStart) / 1000).toFixed(1)}s`);
  tagged = new Proxy(client, {
    get(target, property) {
      if (property === "query")
        return (params: { query: string; clickhouse_settings?: Record<string, unknown> }) => {
          const context = requestContext.getStore();
          if (context) context.calls++;
          const tag = context?.tag ?? "";
          if (debug && tag.includes(debug)) console.log(`SQL ${tag}\n${params.query}`);
          return target.query({ ...params, clickhouse_settings: { ...params.clickhouse_settings, ...(process.env.BENCH_NO_CONDITION_CACHE === "1" ? { use_query_condition_cache: 0 } : {}), log_comment: tag } } as never);
        };
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
});

afterAll(async () => {
  if (container) await stopClickHouseContainer(container, client);
});

test(`metric history benchmark (${label})`, async () => {
  const version = await (await client.query({ query: "SELECT version() AS v", format: "JSONEachRow" })).json<{ v: string }>();
  const volume = await (await client.query({ query: "SELECT app_id, metric_name, count() AS rows, uniqExact(service_name, attributes, resource_attributes, scope_version) AS series, min(time) AS first, max(time) AS last FROM metrics_raw GROUP BY app_id, metric_name ORDER BY app_id, metric_name", format: "JSONEachRow" })).json();
  const storage = await (await client.query({ query: "SELECT count() AS parts, sum(rows) AS rows, formatReadableSize(sum(data_compressed_bytes)) AS compressed, formatReadableSize(sum(data_uncompressed_bytes)) AS uncompressed FROM system.parts WHERE active AND table = 'metrics_raw'", format: "JSONEachRow" })).json();

  // Correctness: every scenario twice (stability), then exact canonical comparison with the saved baseline.
  const outputs: Record<string, unknown> = {};
  const unstable: string[] = [];
  for (const scenario of correctness.filter((item) => !skipCheck && (!debug || item.name.includes(debug)) && (!fixturesOnly || item.appId !== "hist"))) {
    const first = await run(scenario, `${label}|check|${scenario.name}`);
    const again = await run(scenario, `${label}|check|${scenario.name}`);
    if (JSON.stringify(canonical(first.result)) !== JSON.stringify(canonical(again.result))) unstable.push(scenario.name);
    outputs[scenario.name] = canonical(first.result);
    if (debug) console.log(scenario.name, JSON.stringify(first.result));
  }
  await mkdir(outDir, { recursive: true });
  if (!skipCheck) await writeFile(`${outDir}${label}.outputs.json`, `${JSON.stringify(outputs, null, 1)}\n`);
  let mismatched: string[] = [];
  if (label !== compareTo && !debug && !skipCheck) {
    // Fixture scenarios gained cases after the first baseline; they can be compared
    // with a separate original-code run (BENCH_COMPARE_FIXTURES, e.g. before-fx).
    const fixtureBaseline = process.env.BENCH_COMPARE_FIXTURES;
    const baseline = {
      ...JSON.parse(await readFile(`${outDir}${compareTo}.outputs.json`, "utf8")),
      ...(fixtureBaseline ? JSON.parse(await readFile(`${outDir}${fixtureBaseline}.outputs.json`, "utf8")) : {}),
    };
    mismatched = Object.keys(outputs).filter((name) => JSON.stringify(baseline[name]) !== JSON.stringify(outputs[name]));
    const missing = Object.keys(baseline).filter((name) => !(name in outputs));
    await writeFile(`${outDir}${label}.output-comparison.json`, `${JSON.stringify({ against: compareTo, fixturesAgainst: fixtureBaseline ?? compareTo, scenarios: Object.keys(outputs).length, mismatched, missing, unstable }, null, 2)}\n`);
  }
  console.log(`correctness: ${correctness.length} scenarios, unstable ${unstable.length}, mismatched ${mismatched.length}`);

  const results: Record<string, unknown> = {};
  let performanceFailures = 0;
  if (!skipPerf) {
    for (const scenario of perf) {
      const coldTimes: number[] = [];
      const warmTimes: number[] = [];
      let queries = 0;
      for (let index = 0; index < coldSamples; index++) {
        await dropCaches();
        const sample = await run(scenario, `${label}|cold|${scenario.name}|${index}`);
        coldTimes.push(sample.ms);
        if (sample.failed) performanceFailures++;
        queries = sample.queries;
      }
      const offset = (index: number) => (fixedWarm ? 0 : index * 1_013);
      for (let index = 0; index < warmup; index++) await run(shift(scenario, -offset(index + 1)), `${label}|warmup|${scenario.name}`);
      for (let index = 0; index < samples; index++) {
        const sample = await run(shift(scenario, offset(index + 1)), `${label}|warm|${scenario.name}|${index}`);
        warmTimes.push(sample.ms);
        if (sample.failed) performanceFailures++;
      }
      // Throughput: rounds of concurrent requests with distinct moving windows.
      let throughput: unknown = null;
      if (concurrency > 1 && throughputScenarios.some((name) => scenario.name.startsWith(name))) {
        const latencies: number[] = [];
        const startedAt = performance.now();
        let failures = 0;
        for (let round = 0; round < concurrencyRounds; round++) {
          const batch = await Promise.all(Array.from({ length: concurrency }, (_, index) => run(shift(scenario, 50_000 + (round * concurrency + index) * 1_013), `${label}|conc|${scenario.name}|${round}-${index}`)));
          latencies.push(...batch.map((sample) => sample.ms));
          failures += batch.filter((sample) => sample.failed).length;
        }
        performanceFailures += failures;
        const seconds = (performance.now() - startedAt) / 1000;
        throughput = { concurrency, requests: latencies.length, failures, successfulRequestsPerSecond: +((latencies.length - failures) / seconds).toFixed(2), requestsPerSecond: +(latencies.length / seconds).toFixed(2), latency: stats(latencies) };
      }
      results[scenario.name] = { appId: scenario.appId, kind: scenario.kind, input: scenario.input, queries, warm: stats(warmTimes), cold: stats(coldTimes), throughput };
      console.log(`${scenario.name}: warm median ${(results[scenario.name] as { warm: { median: number } }).warm.median}ms`);
    }
    await client.command({ query: "SYSTEM FLUSH LOGS" });
    // Per request: sum over its queries; then median across samples of that mode.
    const log = await (
      await client.query({
        format: "JSONEachRow",
        query: `SELECT splitByChar('|', log_comment)[2] AS mode, splitByChar('|', log_comment)[3] AS scenario, log_comment, count() AS queries, sum(read_rows) AS read_rows, sum(read_bytes) AS read_bytes, max(memory_usage) AS max_query_memory, sum(memory_usage) AS sum_query_memory, sum(query_duration_ms) AS server_ms, sum(ProfileEvents['UserTimeMicroseconds'] + ProfileEvents['SystemTimeMicroseconds']) AS cpu_us
          FROM system.query_log WHERE type = 'QueryFinish' AND startsWith(log_comment, ${`'${label}|'`}) AND splitByChar('|', log_comment)[2] IN ('cold', 'warm', 'conc') GROUP BY log_comment ORDER BY log_comment`,
      })
    ).json<{ mode: string; scenario: string; queries: string; read_rows: string; read_bytes: string; max_query_memory: string; sum_query_memory: string; server_ms: string; cpu_us: string }>();
    for (const [name, entry] of Object.entries(results) as [string, Record<string, unknown>][])
      for (const mode of ["warm", "cold", "conc"]) {
        const rows = log.filter((row) => row.scenario === name && row.mode === mode);
        if (!rows.length) continue;
        const median = (key: keyof (typeof rows)[number]) => [...rows.map((row) => Number(row[key]))].sort((a, b) => a - b)[Math.floor(rows.length / 2)];
        entry[`${mode}Server`] = { requests: rows.length, queries: median("queries"), readRows: median("read_rows"), readBytes: median("read_bytes"), maxQueryMemory: median("max_query_memory"), sumQueryMemory: median("sum_query_memory"), serverMs: median("server_ms"), cpuMs: median("cpu_us") / 1000 };
      }
    // Per-query breakdown of the first warm sample of each scenario.
    const breakdown = await (
      await client.query({
        format: "JSONEachRow",
        query: `SELECT splitByChar('|', log_comment)[3] AS scenario, multiIf(position(query, 'history_probe') > 0, 'cumulative (probe+deep+window)', position(query, 'lagInFrame') > 0, 'cumulative (all history)', position(query, 'uniqExact(tuple(metric_type') > 0 OR position(query, 'GROUP BY type, unit, monotonic') > 0, 'definition lookup', position(query, 'system.settings') > 0, 'snapshot capability check', position(query, 'last_seen') > 0, 'view metadata', 'other') AS kind, query_duration_ms AS ms, read_rows, read_bytes, memory_usage FROM system.query_log WHERE type = 'QueryFinish' AND endsWith(log_comment, '|0') AND startsWith(log_comment, '${label}|warm|') ORDER BY scenario, event_time_microseconds`,
      })
    ).json<{ scenario: string }>();
    for (const [name, entry] of Object.entries(results) as [string, Record<string, unknown>][])
      entry.warmQueries = breakdown.filter((row) => row.scenario === name);
    const errors = await (await client.query({ format: "JSONEachRow", query: `SELECT log_comment, exception FROM system.query_log WHERE type != 'QueryFinish' AND type != 'QueryStart' AND startsWith(log_comment, '${label}|') LIMIT 5` })).json();
    if (errors.length) console.log("query errors", errors);
  }
  await writeFile(`${outDir}${label}.json`, `${JSON.stringify({ label, clickhouse: version[0]?.v, node: process.version, warmup, samples, coldSamples, movingWarmWindows: !fixedWarm, concurrency, concurrencyRounds, storage, volume, correctnessScenarios: correctness.length, performanceFailures, conditionCacheDisabled: process.env.BENCH_NO_CONDITION_CACHE === "1", unstable, mismatched, perf: results }, null, 2)}\n`);
  expect(unstable).toEqual([]);
  expect(mismatched).toEqual([]);
  expect(performanceFailures).toBe(0);
});
