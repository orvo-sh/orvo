// Before/after benchmark for getMetricView metric-definition lookups.
//
// Run from apps/app:
//   BENCH_LABEL=before pnpm exec vitest run --config bench/metric-view-lookups/vitest.config.ts
//   BENCH_LABEL=after  pnpm exec vitest run --config bench/metric-view-lookups/vitest.config.ts
//
// Uses a disposable testcontainers ClickHouse (same helper as the integration
// suite), fixed data and a fixed time range, and calls the real service entry
// point (MetricsService.getMetricsExplorer with metricName set). Every
// clickhouse.query call is counted per request. The "after" run compares each
// scenario's full response with the saved "before" output.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";

import { MetricsService } from "$lib/server/services/metrics";
import type { ClickHouse } from "@repo/clickhouse";
import {
  applyClickHouseMigrations,
  getClickHouseTestClient,
  startClickHouseContainer,
  stopClickHouseContainer,
} from "../../tests/helpers/clickhouse";
import { createTestLogger } from "../../tests/helpers/logger";

const label = process.env.BENCH_LABEL ?? "run";
const warmup = Number(process.env.BENCH_WARMUP ?? 5);
const samples = Number(process.env.BENCH_SAMPLES ?? 30);
const outDir = fileURLToPath(new URL("./results/", import.meta.url));

let container: Awaited<ReturnType<typeof startClickHouseContainer>>;
let client: ClickHouse;
let calls: string[] = [];
let counted: ClickHouse;

const date = (value: string) => value.replace("T", " ").replace("Z", "");
const fixtureStart = "2026-11-19T00:00:00.000Z";
const fixtureEnd = "2026-11-19T00:05:00.000Z";
const benchEnd = "2026-11-21T00:00:00.000Z";
const benchStart = "2026-11-20T23:00:00.000Z";
const BENCH_ROWS_PER_METRIC = 345_600; // 20 series x 2 days x 10s

const seedFixture = async () => {
  // Mirrors tests/integration/metrics/unified-metrics.test.ts plus conflicting
  // and cross-app definitions.
  const metrics = {
    app_id: "test",
    received_at: date(fixtureStart),
    expires_at: "2036-01-01 00:00:00",
    metric_unit: "1",
    service_name: "checkout",
    deployment_environment: "production",
    scope_name: "test",
    start_time: date(fixtureStart),
    resource_attributes: { instance: "one" },
    attributes: { queue: "payments" },
    flags: 0,
  };
  const time = (value: string) => `2026-11-19 ${value}`;
  await client.insert({
    table: "metrics_raw",
    format: "JSONEachRow",
    values: [
      { ...metrics, id: "f1", metric_name: "queue.depth", metric_type: "gauge", value_double: 20, time: time("00:01:00") },
      { ...metrics, id: "f2", metric_name: "queue.depth", metric_type: "gauge", value_double: 40, time: time("00:02:00") },
      { ...metrics, id: "f3", app_id: "other", metric_name: "queue.depth", metric_type: "gauge", value_double: 99999, time: time("00:02:00") },
      { ...metrics, id: "f4", app_id: "other", metric_name: "other.only", metric_type: "gauge", value_double: 1, time: time("00:02:00") },
      ...[100, 120, 5, 15].map((value, index) => ({
        ...metrics,
        id: `c${index}`,
        metric_name: "payment.count",
        metric_type: "sum",
        is_monotonic: true,
        aggregation_temporality: "cumulative",
        value_double: value,
        time: index === 0 ? "2026-11-18 23:59:00" : time(`00:0${index}:00`),
        start_time: "2026-11-18 00:00:00",
      })),
      ...[3, 7].map((value, index) => ({
        ...metrics,
        id: `d${index}`,
        metric_name: "delta.count",
        metric_type: "sum",
        is_monotonic: true,
        aggregation_temporality: "delta",
        value_double: value,
        time: time(`00:0${index + 1}:00`),
      })),
      ...[1, 2].map((index) => ({
        ...metrics,
        id: `h${index}`,
        metric_name: "latency.hist",
        metric_type: "histogram",
        aggregation_temporality: "delta",
        histogram_count: 4,
        histogram_sum: 400,
        histogram_bucket_counts: [1, 2, 1],
        histogram_explicit_bounds: [100, 200],
        time: time(`00:0${index}:00`),
      })),
      ...[1, 2].map((index) => ({
        ...metrics,
        id: `ch${index}`,
        metric_name: "cumulative.hist",
        metric_type: "histogram",
        aggregation_temporality: "cumulative",
        histogram_count: 4 * index,
        histogram_sum: 400 * index,
        histogram_bucket_counts: [index, 2 * index, index],
        histogram_explicit_bounds: [100, 200],
        time: index === 1 ? "2026-11-18 23:59:00" : time("00:02:00"),
        start_time: "2026-11-18 00:00:00",
      })),
      { ...metrics, id: "k1", metric_name: "container.cpu.utilization", metric_type: "gauge", value_double: 0.8, container_id: "container-one", container_name: "worker", entity_kind: "container", time: time("00:02:00") },
      { ...metrics, id: "x1", metric_name: "conflict.metric", metric_type: "gauge", value_double: 1, time: time("00:01:00") },
      { ...metrics, id: "x2", metric_name: "conflict.metric", metric_type: "sum", value_double: 2, time: time("00:02:00") },
      { ...metrics, id: "o1", metric_name: "old.only", metric_type: "gauge", value_double: 5, time: "2026-11-10 00:00:00" },
    ],
  });
  await client.insert({
    table: "traces_raw",
    format: "JSONEachRow",
    values: [100, 200, 300, 400, 9000, 9000, 9000].map((duration, index) => ({
      app_id: "test",
      id: `trace-${index}`,
      trace_id: `trace-${index}`,
      span_id: `span-${index}`,
      received_at: date(fixtureStart),
      expires_at: "2036-01-01 00:00:00",
      service_name: index >= 4 ? "background" : "checkout",
      deployment_environment: "production",
      scope_name: "test",
      name: index >= 4 ? "background work" : "/checkout",
      kind: index < 4 ? 2 : [1, 3, 5][index - 4],
      status_code: index >= 3 ? 2 : 1,
      duration_ns: duration * 1000000,
      start_time: `2026-11-19 00:0${(index % 4) + 1}:00`,
      end_time: `2026-11-19 00:0${(index % 4) + 1}:01`,
      span_attributes: { route: "/checkout" },
    })),
  });
};

const seedBench = async () => {
  const common = (prefix: string, name: string, type: string) => `
    concat('${prefix}-', toString(number)) AS id, 'bench' AS app_id,
    toDateTime64('2026-11-19 00:00:00', 3) AS received_at,
    toDateTime64('2036-01-01 00:00:00', 3) AS expires_at,
    '${name}' AS metric_name, '${type}' AS metric_type, '1' AS metric_unit,
    'bench ${type}' AS description,
    concat('svc-', toString(number % 20)) AS service_name,
    if(number % 2 = 0, 'production', 'staging') AS deployment_environment,
    map('instance', toString(number % 20)) AS resource_attributes,
    'bench' AS scope_name, map('queue', 'q') AS attributes,
    toDateTime64('2026-11-19 00:00:00', 3) AS start_time,
    toDateTime64('2026-11-19 00:00:00', 3) + toIntervalSecond(intDiv(number, 20) * 10) AS time,
    toUInt32(0) AS flags`;
  const insert = (select: string) =>
    client.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, metric_name, metric_type, metric_unit, description, service_name, deployment_environment, resource_attributes, scope_name, attributes, start_time, time, flags, value_double, aggregation_temporality, is_monotonic, histogram_count, histogram_sum, histogram_bucket_counts, histogram_explicit_bounds) ${select}`,
    });
  await insert(
    `SELECT ${common("g", "bench.gauge", "gauge")}, toFloat64(number % 97) + 0.5, '', false, NULL, NULL, CAST([] AS Array(UInt64)), CAST([] AS Array(Float64)) FROM numbers(${BENCH_ROWS_PER_METRIC})`,
  );
  await insert(
    `SELECT ${common("c", "bench.counter", "sum")}, toFloat64(intDiv(number, 20) * (1 + number % 3)), 'cumulative', true, NULL, NULL, CAST([] AS Array(UInt64)), CAST([] AS Array(Float64)) FROM numbers(${BENCH_ROWS_PER_METRIC})`,
  );
  await insert(
    `SELECT ${common("h", "bench.hist", "histogram")}, NULL, 'delta', false, toUInt64(3 + number % 3), toFloat64(300 + number % 50), CAST([number % 3, 2, 1] AS Array(UInt64)), CAST([100, 200] AS Array(Float64)) FROM numbers(${BENCH_ROWS_PER_METRIC})`,
  );
  await client.command({
    query: `INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, status_code, scope_name, service_name, deployment_environment) SELECT concat('t-', toString(number)), 'bench', toDateTime64('2026-11-19 00:00:00', 3), toDateTime64('2036-01-01 00:00:00', 3), concat('tr-', toString(number)), concat('sp-', toString(number)), '/route', if(number % 10 = 0, 1, 2), toDateTime64('2026-11-19 00:00:00', 3) + toIntervalMillisecond(number * 500), toDateTime64('2026-11-19 00:00:00', 3) + toIntervalMillisecond(number * 500 + 50), toInt64((number % 1000) * 1000000), if(number % 17 = 0, 2, 1), 'bench', concat('svc-', toString(number % 20)), 'production' FROM numbers(345600)`,
  });
  await client.command({ query: "OPTIMIZE TABLE metrics_raw FINAL" });
  await client.command({ query: "OPTIMIZE TABLE traces_raw FINAL" });
};

const fixtureTime = { kind: "range" as const, start: fixtureStart, end: fixtureEnd };
const benchTime = { kind: "range" as const, start: benchStart, end: benchEnd };

// [scenario, appId, input]
const scenarios: [string, string, Record<string, unknown>][] = [
  ["fixture gauge avg by service", "test", { metricName: "queue.depth", aggregation: "avg", groupBy: "service" }],
  ["fixture gauge current", "test", { metricName: "queue.depth", aggregation: "current", groupBy: "none" }],
  ["fixture cumulative counter rate_per_min", "test", { metricName: "payment.count", aggregation: "rate_per_min", groupBy: "service" }],
  ["fixture cumulative counter total", "test", { metricName: "payment.count", aggregation: "total", groupBy: "none" }],
  ["fixture delta counter increase", "test", { metricName: "delta.count", aggregation: "increase", groupBy: "environment" }],
  ["fixture delta histogram p95", "test", { metricName: "latency.hist", aggregation: "p95", groupBy: "service" }],
  ["fixture cumulative histogram avg", "test", { metricName: "cumulative.hist", aggregation: "avg", groupBy: "none" }],
  ["fixture container gauge with entityKinds", "test", { metricName: "container.cpu.utilization", aggregation: "avg", groupBy: "none", entityKinds: ["container"] }],
  ["fixture derived $request.count total", "test", { metricName: "$request.count", aggregation: "total", groupBy: "service" }],
  ["fixture derived $request.duration p95", "test", { metricName: "$request.duration", aggregation: "p95", groupBy: "none" }],
  ["fixture derived $request.error_rate avg", "test", { metricName: "$request.error_rate", aggregation: "avg", groupBy: "none" }],
  ["fixture service filter", "test", { metricName: "queue.depth", aggregation: "avg", groupBy: "none", services: ["checkout"] }],
  ["invalid aggregation (gauge increase)", "test", { metricName: "queue.depth", aggregation: "increase", groupBy: "none" }],
  ["invalid aggregation (derived)", "test", { metricName: "$request.count", aggregation: "p95", groupBy: "none" }],
  ["missing metric", "test", { metricName: "does.not.exist", aggregation: "avg", groupBy: "none" }],
  ["unknown $-prefixed metric", "test", { metricName: "$nope", aggregation: "avg", groupBy: "none" }],
  ["conflicting definition", "test", { metricName: "conflict.metric", aggregation: "avg", groupBy: "none" }],
  ["empty result (defined, no rows in window)", "test", { metricName: "old.only", aggregation: "avg", groupBy: "none" }],
  ["empty result (service filter excludes all)", "test", { metricName: "queue.depth", aggregation: "avg", groupBy: "none", services: ["nobody"] }],
  ["app isolation: other app sees own value", "other", { metricName: "queue.depth", aggregation: "avg", groupBy: "none" }],
  ["app isolation: metric only in other app", "test", { metricName: "other.only", aggregation: "avg", groupBy: "none" }],
  ["app isolation: derived in other app", "other", { metricName: "$request.count", aggregation: "total", groupBy: "none" }],
  ["bench gauge avg by service (1h of 2d)", "bench", { metricName: "bench.gauge", aggregation: "avg", groupBy: "service", time: benchTime }],
  ["bench counter rate_per_min (1h of 2d)", "bench", { metricName: "bench.counter", aggregation: "rate_per_min", groupBy: "service", time: benchTime }],
  ["bench histogram p95 (1h of 2d)", "bench", { metricName: "bench.hist", aggregation: "p95", groupBy: "service", time: benchTime }],
  ["bench derived $request.duration p95 (1h of 2d)", "bench", { metricName: "$request.duration", aggregation: "p95", groupBy: "service", time: benchTime }],
];

// Only ordering that comes from unordered ClickHouse GROUP BY output is normalized.
const canonical = (value: unknown): unknown => {
  if (!value || typeof value !== "object") return value;
  const result = structuredClone(value) as {
    success?: boolean;
    data?: {
      series?: { name: string }[];
      facets?: { services?: { value: string }[]; environments?: { value: string }[] };
    };
  };
  if (result.data?.series) result.data.series.sort((a, b) => a.name.localeCompare(b.name));
  for (const key of ["services", "environments"] as const)
    result.data?.facets?.[key]?.sort((a, b) => a.value.localeCompare(b.value));
  return result;
};

const stats = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return {
    n: values.length,
    mean: +mean.toFixed(3),
    median: +at(0.5).toFixed(3),
    p95: +at(0.95).toFixed(3),
    min: +sorted[0].toFixed(3),
    max: +sorted.at(-1)!.toFixed(3),
    stddev: +Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length).toFixed(3),
  };
};

beforeAll(async () => {
  container = await startClickHouseContainer();
  client = getClickHouseTestClient(container);
  await applyClickHouseMigrations(client);
  await seedFixture();
  await seedBench();
  counted = new Proxy(client, {
    get(target, property) {
      if (property === "query")
        return (params: { query: string }) => {
          calls.push(params.query);
          return target.query(params as never);
        };
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
});

afterAll(async () => {
  if (container) await stopClickHouseContainer(container, client);
});

test(`metric view benchmark (${label})`, async () => {
  const service = new MetricsService(counted, createTestLogger() as never);
  const version = await (await client.query({ query: "SELECT version() AS v", format: "JSONEachRow" })).json<{ v: string }>();
  const run = async ([, appId, input]: (typeof scenarios)[number]) => {
    calls = [];
    const startedAt = performance.now();
    const result = await service.getMetricsExplorer(
      { time: fixtureTime, bucketCount: 10, ...input } as never,
      { appId },
    );
    const ms = performance.now() - startedAt;
    const definitionLookups = calls.filter((query) => query.includes("uniqExact(tuple(metric_type, metric_unit, is_monotonic))") || query.includes("GROUP BY type, unit, monotonic")).length;
    return { result, ms, queries: calls.length, definitionLookups };
  };

  const outputs: Record<string, unknown> = {};
  const counts: Record<string, { queries: number; definitionLookups: number }> = {};
  for (const scenario of scenarios) {
    const first = await run(scenario);
    const again = await run(scenario);
    // Output must be stable run-to-run before it can be compared across builds.
    expect(canonical(again.result), scenario[0]).toEqual(canonical(first.result));
    outputs[scenario[0]] = canonical(first.result);
    counts[scenario[0]] = { queries: first.queries, definitionLookups: first.definitionLookups };
  }

  for (let index = 0; index < warmup; index++) for (const scenario of scenarios) await run(scenario);
  const timings: Record<string, number[]> = Object.fromEntries(scenarios.map(([name]) => [name, []]));
  // Round-robin so drift affects every scenario equally.
  for (let index = 0; index < samples; index++)
    for (const scenario of scenarios) {
      const sample = await run(scenario);
      timings[scenario[0]].push(sample.ms);
      expect(sample.queries, scenario[0]).toBe(counts[scenario[0]].queries);
    }

  const report = {
    label,
    clickhouse: version[0]?.v,
    node: process.version,
    warmup,
    samples,
    benchRowsPerMetric: BENCH_ROWS_PER_METRIC,
    scenarios: Object.fromEntries(
      scenarios.map(([name, appId]) => [
        name,
        { appId, success: (outputs[name] as { success: boolean }).success, ...counts[name], ms: stats(timings[name]) },
      ]),
    ),
  };
  await mkdir(outDir, { recursive: true });
  await writeFile(`${outDir}${label}.json`, `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(`${outDir}${label}.outputs.json`, `${JSON.stringify(outputs, null, 2)}\n`);

  if (label === "after") {
    const before = JSON.parse(await readFile(`${outDir}before.outputs.json`, "utf8"));
    const mismatched = Object.keys(outputs).filter(
      (name) => JSON.stringify(before[name]) !== JSON.stringify(outputs[name]),
    );
    await writeFile(
      `${outDir}output-comparison.json`,
      `${JSON.stringify({ scenarios: Object.keys(outputs).length, mismatched }, null, 2)}\n`,
    );
    expect(mismatched).toEqual([]);
  }
});
