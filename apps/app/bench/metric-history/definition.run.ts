// Micro-benchmark for the metric definition lookup (readMetricDefinition),
// which must keep its all-history semantics: a metric resolves only when every
// retained row agrees on (type, unit, monotonic).
//
// Run from apps/app:
//   pnpm exec vitest run --config bench/metric-history/vitest.config.ts bench/metric-history/definition.run.ts
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";

import type { ClickHouse } from "@repo/clickhouse";
import {
  applyClickHouseMigrations,
  getClickHouseTestClient,
  startClickHouseContainer,
  stopClickHouseContainer,
} from "../../tests/helpers/clickhouse";

const samples = Number(process.env.BENCH_SAMPLES ?? 15);
const outDir = fileURLToPath(new URL("./results/", import.meta.url));
let container: Awaited<ReturnType<typeof startClickHouseContainer>>;
let client: ClickHouse;

const quote = (value: string) => `'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
const variants: Record<string, (app: string, name: string) => string> = {
  current: (app, name) =>
    `SELECT any(metric_type) AS type, any(metric_unit) AS unit, any(is_monotonic) AS monotonic, any(description) AS description FROM metrics_raw WHERE app_id = ${quote(app)} AND metric_name = ${quote(name)} HAVING count() > 0 AND uniqExact(tuple(metric_type, metric_unit, is_monotonic)) = 1`,
  grouped: (app, name) =>
    `SELECT metric_type AS type, metric_unit AS unit, is_monotonic AS monotonic, any(description) AS description FROM metrics_raw WHERE app_id = ${quote(app)} AND metric_name = ${quote(name)} GROUP BY type, unit, monotonic LIMIT 2`,
};
// The grouped variant resolves only when exactly one group comes back.
const resolve = (variant: string, rows: Record<string, unknown>[]) =>
  variant === "grouped" ? (rows.length === 1 ? rows[0] : null) : (rows[0] ?? null);

beforeAll(async () => {
  container = await startClickHouseContainer(process.env.BENCH_IMAGE);
  client = getClickHouseTestClient(container);
  await applyClickHouseMigrations(client);
  const insert = (metric: string, count: number, type: string, unit = "1", monotonic = "true", description = `'history ${metric}'`) =>
    client.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, metric_name, metric_type, metric_unit, description, service_name, deployment_environment, resource_attributes, scope_name, attributes, start_time, time, flags, value_double, aggregation_temporality, is_monotonic) SELECT concat('${metric}-', toString(number)), 'hist', toDateTime64('2026-11-01 00:00:00', 3), toDateTime64('2036-01-01 00:00:00', 3), '${metric}', '${type}', '${unit}', ${description}, concat('svc-', toString(number % 20)), 'production', map('service.instance.id', toString(number % 300)), 'bench', map('http.route', toString(number % 15)), toDateTime64('2026-11-17 00:00:00', 3), toDateTime64('2026-12-01 00:00:00', 3) - toIntervalSecond((intDiv(number, 300) + 1) * 60), 0, toFloat64(number), 'cumulative', ${monotonic} FROM numbers(${count})`,
      clickhouse_settings: { max_partitions_per_insert_block: 1000 },
    });
  await insert("hist.counter", 6_048_000, "sum");
  await insert("hist.gauge", 3_000_000, "gauge", "1", "false");
  // Conflicts appear in a small share of rows, deep in history.
  await insert("conflict.unit", 3_000_000, "sum");
  await client.command({ query: "INSERT INTO metrics_raw (id, app_id, received_at, expires_at, metric_name, metric_type, metric_unit, service_name, time, start_time, is_monotonic) VALUES ('u1', 'hist', now64(), '2036-01-01 00:00:00', 'conflict.unit', 'sum', 'ms', 'svc-3', '2026-11-18 00:00:00', '2026-11-18 00:00:00', true), ('m1', 'hist', now64(), '2036-01-01 00:00:00', 'conflict.monotonic', 'sum', '1', 'svc-1', '2026-11-18 00:00:00', '2026-11-18 00:00:00', true), ('m2', 'hist', now64(), '2036-01-01 00:00:00', 'conflict.monotonic', 'sum', '1', 'svc-1', '2026-11-19 00:00:00', '2026-11-18 00:00:00', false), ('o1', 'other', now64(), '2036-01-01 00:00:00', 'hist.counter', 'gauge', 's', 'svc-1', '2026-11-19 00:00:00', '2026-11-18 00:00:00', false)" });
  await client.command({ query: "OPTIMIZE TABLE metrics_raw FINAL", clickhouse_settings: { max_execution_time: 3600 } });
});

afterAll(async () => {
  if (container) await stopClickHouseContainer(container, client);
});

test("definition lookup variants", async () => {
  const cases: [string, string][] = [["hist", "hist.counter"], ["hist", "hist.gauge"], ["hist", "conflict.unit"], ["hist", "conflict.monotonic"], ["hist", "missing"], ["other", "hist.counter"], ["other", "hist.gauge"]];
  const report: Record<string, unknown> = {};
  for (const [app, name] of cases) {
    const outputs: Record<string, unknown> = {};
    for (const [variant, sql] of Object.entries(variants)) {
      const run = async (tag: string) => {
        const startedAt = performance.now();
        const rows = await (await client.query({ format: "JSONEachRow", query: sql(app, name), clickhouse_settings: { log_comment: tag } })).json<Record<string, unknown>>();
        return { rows, ms: performance.now() - startedAt };
      };
      outputs[variant] = resolve(variant, (await run("warmup")).rows);
      const times: number[] = [];
      for (let index = 0; index < samples; index++) times.push((await run(`def|${app}|${name}|${variant}`)).ms);
      times.sort((a, b) => a - b);
      report[`${app} ${name} ${variant}`] = { medianMs: +times[Math.floor(times.length / 2)].toFixed(1) };
    }
    expect(outputs.grouped, `${app} ${name}`).toEqual(outputs.current);
    report[`${app} ${name} output`] = outputs.current;
  }
  await client.command({ query: "SYSTEM FLUSH LOGS" });
  const log = await (await client.query({ format: "JSONEachRow", query: "SELECT log_comment, median(query_duration_ms) AS server_ms, median(read_rows) AS read_rows, median(read_bytes) AS read_bytes, median(memory_usage) AS memory FROM system.query_log WHERE type = 'QueryFinish' AND startsWith(log_comment, 'def|') GROUP BY log_comment ORDER BY log_comment" })).json();
  await mkdir(outDir, { recursive: true });
  await writeFile(`${outDir}definition.json`, `${JSON.stringify({ samples, report, log }, null, 2)}\n`);
  console.log(JSON.stringify(log, null, 1));
});
