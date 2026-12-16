import { resolve } from 'node:path';

import { MetricsService } from '$lib/server/services/metrics';
import type { ClickHouse } from '@repo/clickhouse';

import { traceRequest, withDisposableClickHouse } from '../runtime/clickhouse';
import { createBenchmarkLogger } from '../runtime/logger';
import {
  assertBaselineOutputsExist,
  assertWritableLabel,
  canonical,
  collectProvenance,
  compareExactOutputs,
  readJson,
  stats,
  suiteRunsDir,
  validateLabel,
  writeJson
} from '../runtime/metrics';

type MetricViewLookupsOptions = {
  label: string;
  profile: 'full' | 'smoke';
  overwrite?: boolean;
  compare?: string;
  image?: string;
  warmup?: number;
  samples?: number;
  noConditionCache?: boolean;
  outDir?: string;
  verbose?: boolean;
};

const date = (value: string) => value.replace('T', ' ').replace('Z', '');
const fixtureStart = '2026-11-19T00:00:00.000Z';
const fixtureEnd = '2026-11-19T00:05:00.000Z';
const benchEnd = '2026-11-21T00:00:00.000Z';
const benchStart = '2026-11-20T23:00:00.000Z';
const BENCH_ROWS_PER_METRIC = 345_600; // 20 series x 2 days x 10s

const fixtureTime = {
  kind: 'range' as const,
  start: fixtureStart,
  end: fixtureEnd
};
const benchTime = {
  kind: 'range' as const,
  start: benchStart,
  end: benchEnd
};

const scenarios: [string, string, Record<string, unknown>][] = [
  [
    'fixture gauge avg by service',
    'test',
    { metricName: 'queue.depth', aggregation: 'avg', groupBy: 'service' }
  ],
  [
    'fixture gauge current',
    'test',
    { metricName: 'queue.depth', aggregation: 'current', groupBy: 'none' }
  ],
  [
    'fixture cumulative counter rate_per_min',
    'test',
    {
      metricName: 'payment.count',
      aggregation: 'rate_per_min',
      groupBy: 'service'
    }
  ],
  [
    'fixture cumulative counter total',
    'test',
    { metricName: 'payment.count', aggregation: 'total', groupBy: 'none' }
  ],
  [
    'fixture delta counter increase',
    'test',
    {
      metricName: 'delta.count',
      aggregation: 'increase',
      groupBy: 'environment'
    }
  ],
  [
    'fixture delta histogram p95',
    'test',
    { metricName: 'latency.hist', aggregation: 'p95', groupBy: 'service' }
  ],
  [
    'fixture cumulative histogram avg',
    'test',
    { metricName: 'cumulative.hist', aggregation: 'avg', groupBy: 'none' }
  ],
  [
    'fixture container gauge with entityKinds',
    'test',
    {
      metricName: 'container.cpu.utilization',
      aggregation: 'avg',
      groupBy: 'none',
      entityKinds: ['container']
    }
  ],
  [
    'fixture derived $request.count total',
    'test',
    { metricName: '$request.count', aggregation: 'total', groupBy: 'service' }
  ],
  [
    'fixture derived $request.duration p95',
    'test',
    { metricName: '$request.duration', aggregation: 'p95', groupBy: 'none' }
  ],
  [
    'fixture derived $request.error_rate avg',
    'test',
    { metricName: '$request.error_rate', aggregation: 'avg', groupBy: 'none' }
  ],
  [
    'fixture service filter',
    'test',
    {
      metricName: 'queue.depth',
      aggregation: 'avg',
      groupBy: 'none',
      services: ['checkout']
    }
  ],
  [
    'invalid aggregation (gauge increase)',
    'test',
    { metricName: 'queue.depth', aggregation: 'increase', groupBy: 'none' }
  ],
  [
    'invalid aggregation (derived)',
    'test',
    { metricName: '$request.count', aggregation: 'p95', groupBy: 'none' }
  ],
  ['missing metric', 'test', { metricName: 'does.not.exist', aggregation: 'avg', groupBy: 'none' }],
  [
    'unknown $-prefixed metric',
    'test',
    { metricName: '$nope', aggregation: 'avg', groupBy: 'none' }
  ],
  [
    'conflicting definition',
    'test',
    { metricName: 'conflict.metric', aggregation: 'avg', groupBy: 'none' }
  ],
  [
    'empty result (defined, no rows in window)',
    'test',
    { metricName: 'old.only', aggregation: 'avg', groupBy: 'none' }
  ],
  [
    'empty result (service filter excludes all)',
    'test',
    {
      metricName: 'queue.depth',
      aggregation: 'avg',
      groupBy: 'none',
      services: ['nobody']
    }
  ],
  [
    'app isolation: other app sees own value',
    'other',
    { metricName: 'queue.depth', aggregation: 'avg', groupBy: 'none' }
  ],
  [
    'app isolation: metric only in other app',
    'test',
    { metricName: 'other.only', aggregation: 'avg', groupBy: 'none' }
  ],
  [
    'app isolation: derived in other app',
    'other',
    { metricName: '$request.count', aggregation: 'total', groupBy: 'none' }
  ],
  [
    'bench gauge avg by service (1h of 2d)',
    'bench',
    {
      metricName: 'bench.gauge',
      aggregation: 'avg',
      groupBy: 'service',
      time: benchTime
    }
  ],
  [
    'bench counter rate_per_min (1h of 2d)',
    'bench',
    {
      metricName: 'bench.counter',
      aggregation: 'rate_per_min',
      groupBy: 'service',
      time: benchTime
    }
  ],
  [
    'bench histogram p95 (1h of 2d)',
    'bench',
    {
      metricName: 'bench.hist',
      aggregation: 'p95',
      groupBy: 'service',
      time: benchTime
    }
  ],
  [
    'bench derived $request.duration p95 (1h of 2d)',
    'bench',
    {
      metricName: '$request.duration',
      aggregation: 'p95',
      groupBy: 'service',
      time: benchTime
    }
  ]
];

const seedFixture = async (client: ClickHouse) => {
  const metrics = {
    app_id: 'test',
    received_at: date(fixtureStart),
    expires_at: '2036-01-01 00:00:00',
    metric_unit: '1',
    service_name: 'checkout',
    deployment_environment: 'production',
    scope_name: 'test',
    start_time: date(fixtureStart),
    resource_attributes: { instance: 'one' },
    attributes: { queue: 'payments' },
    flags: 0
  };
  const time = (value: string) => `2026-11-19 ${value}`;
  await client.insert({
    table: 'metrics_raw',
    format: 'JSONEachRow',
    values: [
      {
        ...metrics,
        id: 'f1',
        metric_name: 'queue.depth',
        metric_type: 'gauge',
        value_double: 20,
        time: time('00:01:00')
      },
      {
        ...metrics,
        id: 'f2',
        metric_name: 'queue.depth',
        metric_type: 'gauge',
        value_double: 40,
        time: time('00:02:00')
      },
      {
        ...metrics,
        id: 'f3',
        app_id: 'other',
        metric_name: 'queue.depth',
        metric_type: 'gauge',
        value_double: 99999,
        time: time('00:02:00')
      },
      {
        ...metrics,
        id: 'f4',
        app_id: 'other',
        metric_name: 'other.only',
        metric_type: 'gauge',
        value_double: 1,
        time: time('00:02:00')
      },
      ...[100, 120, 5, 15].map((value, index) => ({
        ...metrics,
        id: `c${index}`,
        metric_name: 'payment.count',
        metric_type: 'sum',
        is_monotonic: true,
        aggregation_temporality: 'cumulative',
        value_double: value,
        time: index === 0 ? '2026-11-18 23:59:00' : time(`00:0${index}:00`),
        start_time: '2026-11-18 00:00:00'
      })),
      ...[3, 7].map((value, index) => ({
        ...metrics,
        id: `d${index}`,
        metric_name: 'delta.count',
        metric_type: 'sum',
        is_monotonic: true,
        aggregation_temporality: 'delta',
        value_double: value,
        time: time(`00:0${index + 1}:00`)
      })),
      ...[1, 2].map((index) => ({
        ...metrics,
        id: `h${index}`,
        metric_name: 'latency.hist',
        metric_type: 'histogram',
        aggregation_temporality: 'delta',
        histogram_count: 4,
        histogram_sum: 400,
        histogram_bucket_counts: [1, 2, 1],
        histogram_explicit_bounds: [100, 200],
        time: time(`00:0${index}:00`)
      })),
      ...[1, 2].map((index) => ({
        ...metrics,
        id: `ch${index}`,
        metric_name: 'cumulative.hist',
        metric_type: 'histogram',
        aggregation_temporality: 'cumulative',
        histogram_count: 4 * index,
        histogram_sum: 400 * index,
        histogram_bucket_counts: [index, 2 * index, index],
        histogram_explicit_bounds: [100, 200],
        time: index === 1 ? '2026-11-18 23:59:00' : time('00:02:00'),
        start_time: '2026-11-18 00:00:00'
      })),
      {
        ...metrics,
        id: 'k1',
        metric_name: 'container.cpu.utilization',
        metric_type: 'gauge',
        value_double: 0.8,
        container_id: 'container-one',
        container_name: 'worker',
        entity_kind: 'container',
        time: time('00:02:00')
      },
      {
        ...metrics,
        id: 'x1',
        metric_name: 'conflict.metric',
        metric_type: 'gauge',
        value_double: 1,
        time: time('00:01:00')
      },
      {
        ...metrics,
        id: 'x2',
        metric_name: 'conflict.metric',
        metric_type: 'sum',
        value_double: 2,
        time: time('00:02:00')
      },
      {
        ...metrics,
        id: 'o1',
        metric_name: 'old.only',
        metric_type: 'gauge',
        value_double: 5,
        time: '2026-11-10 00:00:00'
      }
    ]
  });
  await client.insert({
    table: 'traces_raw',
    format: 'JSONEachRow',
    values: [100, 200, 300, 400, 9000, 9000, 9000].map((duration, index) => ({
      app_id: 'test',
      id: `trace-${index}`,
      trace_id: `trace-${index}`,
      span_id: `span-${index}`,
      received_at: date(fixtureStart),
      expires_at: '2036-01-01 00:00:00',
      service_name: index >= 4 ? 'background' : 'checkout',
      deployment_environment: 'production',
      scope_name: 'test',
      name: index >= 4 ? 'background work' : '/checkout',
      kind: index < 4 ? 2 : [1, 3, 5][index - 4],
      status_code: index >= 3 ? 2 : 1,
      duration_ns: duration * 1_000_000,
      start_time: `2026-11-19 00:0${(index % 4) + 1}:00`,
      end_time: `2026-11-19 00:0${(index % 4) + 1}:01`,
      span_attributes: { route: '/checkout' }
    }))
  });
};

const seedBench = async (client: ClickHouse) => {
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
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, metric_name, metric_type, metric_unit, description, service_name, deployment_environment, resource_attributes, scope_name, attributes, start_time, time, flags, value_double, aggregation_temporality, is_monotonic, histogram_count, histogram_sum, histogram_bucket_counts, histogram_explicit_bounds) ${select}`
    });
  await insert(
    `SELECT ${common('g', 'bench.gauge', 'gauge')}, toFloat64(number % 97) + 0.5, '', false, NULL, NULL, CAST([] AS Array(UInt64)), CAST([] AS Array(Float64)) FROM numbers(${BENCH_ROWS_PER_METRIC})`
  );
  await insert(
    `SELECT ${common('c', 'bench.counter', 'sum')}, toFloat64(intDiv(number, 20) * (1 + number % 3)), 'cumulative', true, NULL, NULL, CAST([] AS Array(UInt64)), CAST([] AS Array(Float64)) FROM numbers(${BENCH_ROWS_PER_METRIC})`
  );
  await insert(
    `SELECT ${common('h', 'bench.hist', 'histogram')}, NULL, 'delta', false, toUInt64(3 + number % 3), toFloat64(300 + number % 50), CAST([number % 3, 2, 1] AS Array(UInt64)), CAST([100, 200] AS Array(Float64)) FROM numbers(${BENCH_ROWS_PER_METRIC})`
  );
  await client.command({
    query: `INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, status_code, scope_name, service_name, deployment_environment) SELECT concat('t-', toString(number)), 'bench', toDateTime64('2026-11-19 00:00:00', 3), toDateTime64('2036-01-01 00:00:00', 3), concat('tr-', toString(number)), concat('sp-', toString(number)), '/route', if(number % 10 = 0, 1, 2), toDateTime64('2026-11-19 00:00:00', 3) + toIntervalMillisecond(number * 500), toDateTime64('2026-11-19 00:00:00', 3) + toIntervalMillisecond(number * 500 + 50), toInt64((number % 1000) * 1000000), if(number % 17 = 0, 2, 1), 'bench', concat('svc-', toString(number % 20)), 'production' FROM numbers(345600)`
  });
  await client.command({ query: 'OPTIMIZE TABLE metrics_raw FINAL' });
  await client.command({ query: 'OPTIMIZE TABLE traces_raw FINAL' });
};

const runMetricViewLookupsSuite = async (options: MetricViewLookupsOptions) => {
  const outDir = options.outDir ?? suiteRunsDir('metric-view-lookups');
  const label = validateLabel(options.label, '--label');
  const compare = options.compare ? validateLabel(options.compare, '--compare') : undefined;
  if (compare && label === compare) {
    throw new Error(`Refusing self-comparison: --label '${label}' matches --compare '${compare}'.`);
  }
  assertWritableLabel(outDir, label, options.overwrite);
  if (compare) {
    assertBaselineOutputsExist(outDir, compare, '--compare');
  }
  const isSmoke = options.profile === 'smoke';
  const warmup = options.warmup ?? (isSmoke ? 2 : 5);
  const samples = options.samples ?? (isSmoke ? 5 : 30);
  const noConditionCache = options.noConditionCache ?? true;

  return withDisposableClickHouse(
    { image: options.image, noConditionCache },
    async ({ client, tagged, version, image }) => {
      const seedStart = performance.now();
      await seedFixture(client);
      await seedBench(client);
      console.log(
        `[metric-view-lookups] ClickHouse ${version} seeded (${BENCH_ROWS_PER_METRIC} rows/metric + traces) in ${((performance.now() - seedStart) / 1000).toFixed(1)}s`
      );

      const service = new MetricsService(tagged, createBenchmarkLogger(options.verbose));

      const execute = async ([name, appId, input]: (typeof scenarios)[number], tag: string) => {
        const startedAt = performance.now();
        const {
          value: result,
          calls,
          queries
        } = await traceRequest(tag, () =>
          service.getMetricsExplorer({ time: fixtureTime, bucketCount: 10, ...input } as never, {
            appId
          })
        );
        const definitionLookups = queries.filter(
          (query) =>
            query.includes('uniqExact(tuple(metric_type, metric_unit, is_monotonic))') ||
            query.includes('GROUP BY type, unit, monotonic')
        ).length;
        return {
          name,
          result,
          ms: performance.now() - startedAt,
          queries: calls,
          definitionLookups
        };
      };

      const outputs: Record<string, unknown> = {};
      const counts: Record<string, { queries: number; definitionLookups: number }> = {};
      const unstable: string[] = [];

      for (const scenario of scenarios) {
        const first = await execute(scenario, `${options.label}|check|${scenario[0]}`);
        const again = await execute(scenario, `${options.label}|check|${scenario[0]}`);
        if (JSON.stringify(canonical(again.result)) !== JSON.stringify(canonical(first.result))) {
          unstable.push(scenario[0]);
        }
        outputs[scenario[0]] = canonical(first.result);
        counts[scenario[0]] = {
          queries: first.queries,
          definitionLookups: first.definitionLookups
        };
      }

      for (let index = 0; index < warmup; index++) {
        for (const scenario of scenarios) {
          await execute(scenario, `${options.label}|warmup|${scenario[0]}`);
        }
      }

      const timings: Record<string, number[]> = Object.fromEntries(
        scenarios.map(([name]) => [name, []])
      );
      let queryCountDrift = 0;
      for (let index = 0; index < samples; index++) {
        for (const scenario of scenarios) {
          const sample = await execute(scenario, `${options.label}|warm|${scenario[0]}|${index}`);
          timings[scenario[0]].push(sample.ms);
          if (sample.queries !== counts[scenario[0]].queries) {
            queryCountDrift++;
          }
        }
      }

      await writeJson(resolve(outDir, `${options.label}.outputs.json`), outputs);

      let mismatched: string[] = [];
      let missing: string[] = [];
      let extra: string[] = [];
      if (options.compare) {
        const baseline = await readJson<Record<string, unknown>>(
          resolve(outDir, `${options.compare}.outputs.json`)
        );
        const comparison = compareExactOutputs(baseline, outputs);
        mismatched = comparison.mismatched;
        missing = comparison.missing;
        extra = comparison.extra;
        await writeJson(resolve(outDir, `${options.label}.output-comparison.json`), {
          against: options.compare,
          scenarios: comparison.scenarios,
          mismatched,
          missing,
          extra,
          unstable
        });
      }

      const summaryPath = resolve(outDir, `${label}.json`);
      await writeJson(summaryPath, {
        suite: 'metric-view-lookups',
        label,
        profile: options.profile,
        provenance: collectProvenance({
          clickhouseImage: image,
          clickhouseVersion: version
        }),
        clickhouse: version,
        node: process.version,
        warmup,
        samples,
        conditionCacheDisabled: noConditionCache,
        benchRowsPerMetric: BENCH_ROWS_PER_METRIC,
        unstable,
        mismatched,
        missing,
        extra,
        queryCountDrift,
        scenarios: Object.fromEntries(
          scenarios.map(([name, appId]) => [
            name,
            {
              appId,
              success: (outputs[name] as { success: boolean }).success,
              ...counts[name],
              ms: stats(timings[name])
            }
          ])
        )
      });

      const ok =
        unstable.length === 0 &&
        mismatched.length === 0 &&
        missing.length === 0 &&
        extra.length === 0 &&
        queryCountDrift === 0;
      console.log(
        `[metric-view-lookups] wrote ${summaryPath} (ok=${ok}, scenarios=${scenarios.length}, unstable=${unstable.length}, mismatched=${mismatched.length})`
      );
      return { ok, summaryPath };
    }
  );
};

export { runMetricViewLookupsSuite, type MetricViewLookupsOptions };
