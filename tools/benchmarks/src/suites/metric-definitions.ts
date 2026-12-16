import { resolve } from 'node:path';

import { withDisposableClickHouse } from '../runtime/clickhouse';
import {
  assertWritableLabel,
  collectProvenance,
  stats,
  suiteRunsDir,
  validateLabel,
  writeJson
} from '../runtime/metrics';

type MetricDefinitionsOptions = {
  label: string;
  profile: 'full' | 'smoke';
  overwrite?: boolean;
  image?: string;
  samples?: number;
  noConditionCache?: boolean;
  outDir?: string;
};

const quote = (value: string) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

const variants: Record<string, (app: string, name: string) => string> = {
  current: (app, name) =>
    `SELECT any(metric_type) AS type, any(metric_unit) AS unit, any(is_monotonic) AS monotonic, any(description) AS description FROM metrics_raw WHERE app_id = ${quote(app)} AND metric_name = ${quote(name)} HAVING count() > 0 AND uniqExact(tuple(metric_type, metric_unit, is_monotonic)) = 1`,
  grouped: (app, name) =>
    `SELECT metric_type AS type, metric_unit AS unit, is_monotonic AS monotonic, any(description) AS description FROM metrics_raw WHERE app_id = ${quote(app)} AND metric_name = ${quote(name)} GROUP BY type, unit, monotonic LIMIT 2`
};

const resolveVariant = (variant: string, rows: Record<string, unknown>[]) =>
  variant === 'grouped' ? (rows.length === 1 ? rows[0] : null) : (rows[0] ?? null);

const runMetricDefinitionsSuite = async (options: MetricDefinitionsOptions) => {
  const outDir = options.outDir ?? suiteRunsDir('metric-definitions');
  const label = validateLabel(options.label, '--label');
  assertWritableLabel(outDir, label, options.overwrite);
  const isSmoke = options.profile === 'smoke';
  const samples = options.samples ?? (isSmoke ? 5 : 15);
  const noConditionCache = options.noConditionCache ?? true;

  return withDisposableClickHouse(
    { image: options.image, noConditionCache },
    async ({ client, version, image }) => {
      const scale = isSmoke ? 0.05 : 1;
      const insert = (
        metric: string,
        count: number,
        type: string,
        unit = '1',
        monotonic = 'true',
        description = `'history ${metric}'`
      ) =>
        client.command({
          query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, metric_name, metric_type, metric_unit, description, service_name, deployment_environment, resource_attributes, scope_name, attributes, start_time, time, flags, value_double, aggregation_temporality, is_monotonic) SELECT concat('${metric}-', toString(number)), 'hist', toDateTime64('2026-11-01 00:00:00', 3), toDateTime64('2036-01-01 00:00:00', 3), '${metric}', '${type}', '${unit}', ${description}, concat('svc-', toString(number % 20)), 'production', map('service.instance.id', toString(number % 300)), 'bench', map('http.route', toString(number % 15)), toDateTime64('2026-11-17 00:00:00', 3), toDateTime64('2026-12-01 00:00:00', 3) - toIntervalSecond((intDiv(number, 300) + 1) * 60), 0, toFloat64(number), 'cumulative', ${monotonic} FROM numbers(${Math.round(count * scale)})`,
          clickhouse_settings: { max_partitions_per_insert_block: '1000' }
        });

      const seedStart = performance.now();
      await insert('hist.counter', 6_048_000, 'sum');
      await insert('hist.gauge', 3_000_000, 'gauge', '1', 'false');
      await insert('conflict.unit', 3_000_000, 'sum');
      await client.command({
        query:
          "INSERT INTO metrics_raw (id, app_id, received_at, expires_at, metric_name, metric_type, metric_unit, service_name, time, start_time, is_monotonic) VALUES ('u1', 'hist', now64(), '2036-01-01 00:00:00', 'conflict.unit', 'sum', 'ms', 'svc-3', '2026-11-18 00:00:00', '2026-11-18 00:00:00', true), ('m1', 'hist', now64(), '2036-01-01 00:00:00', 'conflict.monotonic', 'sum', '1', 'svc-1', '2026-11-18 00:00:00', '2026-11-18 00:00:00', true), ('m2', 'hist', now64(), '2036-01-01 00:00:00', 'conflict.monotonic', 'sum', '1', 'svc-1', '2026-11-19 00:00:00', '2026-11-18 00:00:00', false), ('o1', 'other', now64(), '2036-01-01 00:00:00', 'hist.counter', 'gauge', 's', 'svc-1', '2026-11-19 00:00:00', '2026-11-18 00:00:00', false)"
      });
      await client.command({
        query: 'OPTIMIZE TABLE metrics_raw FINAL',
        clickhouse_settings: { max_execution_time: 3600 }
      });
      console.log(
        `[metric-definitions] ClickHouse ${version} seeded (${options.profile}) in ${((performance.now() - seedStart) / 1000).toFixed(1)}s`
      );

      const cases: [string, string][] = [
        ['hist', 'hist.counter'],
        ['hist', 'hist.gauge'],
        ['hist', 'conflict.unit'],
        ['hist', 'conflict.monotonic'],
        ['hist', 'missing'],
        ['other', 'hist.counter'],
        ['other', 'hist.gauge']
      ];
      const report: Record<string, unknown> = {};
      const mismatched: string[] = [];

      for (const [app, name] of cases) {
        const outputs: Record<string, unknown> = {};
        for (const [variant, sql] of Object.entries(variants)) {
          const execute = async (tag: string) => {
            const startedAt = performance.now();
            const rows = await (
              await client.query({
                format: 'JSONEachRow',
                query: sql(app, name),
                clickhouse_settings: {
                  log_comment: tag,
                  ...(noConditionCache ? { use_query_condition_cache: 0 } : {})
                }
              })
            ).json<Record<string, unknown>>();
            return { rows, ms: performance.now() - startedAt };
          };
          outputs[variant] = resolveVariant(variant, (await execute('warmup')).rows);
          const times: number[] = [];
          for (let index = 0; index < samples; index++) {
            times.push((await execute(`${options.label}|def|${app}|${name}|${variant}`)).ms);
          }
          report[`${app} ${name} ${variant}`] = stats(times);
        }
        if (JSON.stringify(outputs.grouped) !== JSON.stringify(outputs.current)) {
          mismatched.push(`${app} ${name}`);
        }
        report[`${app} ${name} output`] = outputs.current;
      }

      await client.command({ query: 'SYSTEM FLUSH LOGS' });
      const log = await (
        await client.query({
          format: 'JSONEachRow',
          query: `SELECT replaceOne(log_comment, '${options.label}|', '') AS log_comment, median(query_duration_ms) AS server_ms, median(read_rows) AS read_rows, median(read_bytes) AS read_bytes, median(memory_usage) AS memory, any(projections) AS projections FROM system.query_log WHERE type = 'QueryFinish' AND startsWith(log_comment, '${options.label}|def|') GROUP BY log_comment ORDER BY log_comment`
        })
      ).json();

      const summaryPath = resolve(outDir, `${label}.json`);
      await writeJson(summaryPath, {
        suite: 'metric-definitions',
        label,
        profile: options.profile,
        provenance: collectProvenance({
          clickhouseImage: image,
          clickhouseVersion: version
        }),
        clickhouse: version,
        node: process.version,
        samples,
        conditionCacheDisabled: noConditionCache,
        mismatched,
        report,
        log
      });

      const ok = mismatched.length === 0;
      console.log(
        `[metric-definitions] wrote ${summaryPath} (ok=${ok}, mismatched=${mismatched.length})`
      );
      return { ok, summaryPath };
    }
  );
};

export { runMetricDefinitionsSuite, type MetricDefinitionsOptions };
