import { resolve } from 'node:path';

import type { DashboardPanel } from '$lib/dashboards/schema';
import { createGetPanelData } from '$lib/server/services/dashboard/methods/get-panel-data';
import type { ClickHouse } from '@repo/clickhouse';

import {
  dropClickHouseCaches,
  traceRequest,
  withDisposableClickHouse
} from '../runtime/clickhouse';
import { createBenchmarkLogger } from '../runtime/logger';
import {
  assertBaselineOutputsExist,
  assertWritableLabel,
  collectProvenance,
  compareExactOutputs,
  readJson,
  stats,
  suiteRunsDir,
  validateLabel,
  writeJson
} from '../runtime/metrics';

type DashboardPanelsProfile = 'full' | 'smoke' | 'fixtures';

type DashboardPanelsOptions = {
  label: string;
  profile: DashboardPanelsProfile;
  overwrite?: boolean;
  compare?: string;
  image?: string;
  only?: string;
  debug?: string;
  fixedWarm?: boolean;
  noConditionCache?: boolean;
  warmup?: number;
  samples?: number;
  coldSamples?: number;
  concurrency?: number;
  concurrencyRounds?: number;
  outDir?: string;
  verbose?: boolean;
};

type PanelScenario = {
  name: string;
  appId: string;
  panel: DashboardPanel;
  start: string;
  end: string;
};

const basePanel: DashboardPanel = {
  id: 'bench_panel',
  title: 'Bench Panel',
  visualization: 'time_series',
  x: 0,
  y: 0,
  w: 12,
  h: 6,
  source: 'traces',
  measure: 'count',
  aggregation: 'avg',
  metricName: '',
  service: '',
  environment: '',
  groupBy: 'none',
  unit: 'auto',
  text: ''
};

const makePanel = (patch: Partial<DashboardPanel>): DashboardPanel => ({
  ...basePanel,
  ...patch
});

const FIXTURE_START = '2026-11-19T00:00:00.000Z';
const FIXTURE_END = '2026-11-19T01:00:00.000Z';

const BENCH_END = '2026-11-20T02:00:00.000Z';
const BENCH_START = '2026-11-20T01:00:00.000Z';

const comparePanelOutputs = (
  baseline: Record<string, unknown>,
  candidate: Record<string, unknown>
) => {
  const exact = compareExactOutputs(baseline, candidate);
  // Comparison is strict: every bit-level difference is a mismatch. For each
  // mismatch, record how many values differ structurally (shape, strings,
  // integers, or a relative difference above 1e-11) versus numerically, to
  // help diagnose it. These diagnostics never make a mismatch pass.
  const diffDiagnostics: Record<
    string,
    { structural: number; numeric: number; maxRelDiff: number }
  > = {};

  const walk = (
    x: unknown,
    y: unknown,
    statsOut: { structural: number; numericCount: number; maxRelDiff: number }
  ) => {
    if (typeof x === 'number' && typeof y === 'number') {
      if (Object.is(x, y)) return;
      if (Number.isInteger(x) && Number.isInteger(y)) {
        statsOut.structural++;
        return;
      }
      const abs = Math.abs(x - y);
      const rel = abs / Math.max(Math.abs(x), Math.abs(y), 1);
      statsOut.numericCount++;
      if (rel > statsOut.maxRelDiff) statsOut.maxRelDiff = rel;
      if (rel > 1e-11) statsOut.structural++;
      return;
    }
    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) {
        statsOut.structural++;
        return;
      }
      for (let i = 0; i < x.length; i++) walk(x[i], y[i], statsOut);
      return;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const a = x as Record<string, unknown>;
      const b = y as Record<string, unknown>;
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const key of keys) {
        if (!(key in a) || !(key in b)) {
          statsOut.structural++;
          continue;
        }
        walk(a[key], b[key], statsOut);
      }
      return;
    }
    if (x !== y) statsOut.structural++;
  };

  for (const name of exact.mismatched) {
    const info = { structural: 0, numericCount: 0, maxRelDiff: 0 };
    walk(baseline[name], candidate[name], info);
    diffDiagnostics[name] = {
      structural: info.structural,
      numeric: info.numericCount,
      maxRelDiff: info.maxRelDiff
    };
  }

  return {
    scenarios: exact.scenarios,
    mismatched: exact.mismatched,
    diffDiagnostics,
    missing: exact.missing,
    extra: exact.extra,
    ok: exact.mismatched.length === 0 && exact.missing.length === 0 && exact.extra.length === 0
  };
};

const canonicalPanelResult = (value: unknown): unknown => {
  if (!value || typeof value !== 'object') return value;
  const clone = structuredClone(value) as {
    success?: boolean;
    data?: { queriedAt?: string };
  };
  if (clone.data && 'queriedAt' in clone.data) {
    clone.data.queriedAt = '<normalized>';
  }
  return clone;
};

const shiftScenario = (scenario: PanelScenario, offsetMs: number): PanelScenario => ({
  ...scenario,
  start: new Date(new Date(scenario.start).getTime() + offsetMs).toISOString(),
  end: new Date(new Date(scenario.end).getTime() + offsetMs).toISOString()
});

const fixtureScenarios: PanelScenario[] = [
  {
    name: 'fx traces time_series count none',
    appId: 'fx_a',
    panel: makePanel({ source: 'traces', visualization: 'time_series', measure: 'count' }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces time_series count by service (12 groups -> top 8)',
    appId: 'fx_cov',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      measure: 'count',
      groupBy: 'service'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces donut count by service (12 groups -> top 8 + total)',
    appId: 'fx_cov',
    panel: makePanel({
      source: 'traces',
      visualization: 'donut',
      measure: 'count',
      groupBy: 'service'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces stat count with previous window',
    appId: 'fx_a',
    panel: makePanel({ source: 'traces', visualization: 'stat', measure: 'count' }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces stat duration avg unit s with previous window',
    appId: 'fx_a',
    panel: makePanel({
      source: 'traces',
      visualization: 'stat',
      measure: 'duration',
      aggregation: 'avg',
      unit: 's'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces stat error_rate by service',
    appId: 'fx_a',
    panel: makePanel({
      source: 'traces',
      visualization: 'stat',
      measure: 'error_rate',
      groupBy: 'service'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces time_series duration min/max/avg/p50/p95/p99 by service',
    appId: 'fx_a',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      measure: 'duration',
      aggregation: 'p95',
      groupBy: 'service'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces time_series duration min by service',
    appId: 'fx_a',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      measure: 'duration',
      aggregation: 'min',
      groupBy: 'service'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces time_series duration max by service',
    appId: 'fx_a',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      measure: 'duration',
      aggregation: 'max',
      groupBy: 'service'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces time_series duration sum by service',
    appId: 'fx_a',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      measure: 'duration',
      aggregation: 'sum',
      groupBy: 'service'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces server success_rate by endpoint',
    appId: 'fx_http',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'server',
      measure: 'success_rate',
      groupBy: 'endpoint'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces server error_rate table by endpoint',
    appId: 'fx_http',
    panel: makePanel({
      source: 'traces',
      visualization: 'table',
      traceScope: 'server',
      measure: 'error_rate',
      groupBy: 'endpoint'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces server count by http_status',
    appId: 'fx_http',
    panel: makePanel({
      source: 'traces',
      visualization: 'bar',
      traceScope: 'server',
      measure: 'count',
      groupBy: 'http_status'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces ai total_tokens by model',
    appId: 'fx_ai',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'ai',
      measure: 'total_tokens',
      groupBy: 'model'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces ai input_tokens by provider',
    appId: 'fx_ai',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'ai',
      measure: 'input_tokens',
      groupBy: 'provider'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces ai input_output_ratio by model (includes zero output null)',
    appId: 'fx_ai',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'ai',
      measure: 'input_output_ratio',
      groupBy: 'model'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx traces ai model+provider filter empty',
    appId: 'fx_ai',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'ai',
      measure: 'total_tokens',
      model: 'absent-model',
      provider: 'provider-a'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx logs time_series count by severity',
    appId: 'fx_a',
    panel: makePanel({
      source: 'logs',
      visualization: 'time_series',
      measure: 'count',
      groupBy: 'severity'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx logs gauge error_rate with service+env filter',
    appId: 'fx_a',
    panel: makePanel({
      source: 'logs',
      visualization: 'gauge',
      measure: 'error_rate',
      service: 'api',
      environment: 'production'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx logs list visualization',
    appId: 'fx_a',
    panel: makePanel({
      source: 'logs',
      visualization: 'logs',
      measure: 'count'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics cpu_busy avg by host',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'system.cpu.utilization',
      metricState: 'idle',
      metricTransform: 'cpu_busy',
      aggregation: 'avg',
      groupBy: 'host'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics percent max by host',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'system.memory.utilization',
      metricState: 'used',
      metricTransform: 'percent',
      aggregation: 'max',
      groupBy: 'host'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics sum additive by service',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'app.bytes',
      aggregation: 'sum',
      groupBy: 'service',
      unit: 'bytes'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics histogram avg by host',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'http.duration',
      aggregation: 'avg',
      groupBy: 'host',
      unit: 's'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics histogram p95 by host',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'http.duration',
      aggregation: 'p95',
      groupBy: 'host'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics gauge p99 by host',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'queue.depth',
      aggregation: 'p99',
      groupBy: 'host'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics rate_per_sec cumulative with reset time_series',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'system.network.io',
      aggregation: 'rate_per_sec',
      groupBy: 'host',
      unit: 'bytes/s'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics rate_per_sec cumulative stat with previous',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'stat',
      measure: 'value',
      metricName: 'system.network.io',
      aggregation: 'rate_per_sec',
      groupBy: 'host',
      unit: 'bytes/s'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics rate_per_sec delta time_series',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'delta.io',
      aggregation: 'rate_per_sec',
      groupBy: 'host'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics conflicting units error (across groups)',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'conflict.unit',
      aggregation: 'avg',
      groupBy: 'host'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx metrics incompatible unit error',
    appId: 'fx_m',
    panel: makePanel({
      source: 'metrics',
      visualization: 'stat',
      measure: 'value',
      metricName: 'http.duration',
      aggregation: 'avg',
      unit: 'bytes'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx empty traces count',
    appId: 'fx_empty',
    panel: makePanel({ source: 'traces', visualization: 'time_series', measure: 'count' }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx empty traces stat count',
    appId: 'fx_empty',
    panel: makePanel({ source: 'traces', visualization: 'stat', measure: 'count' }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx empty traces ai total_tokens',
    appId: 'fx_empty',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'ai',
      measure: 'total_tokens'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx empty metrics sum',
    appId: 'fx_empty',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'missing.metric',
      aggregation: 'sum'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx empty metrics rate_per_sec',
    appId: 'fx_empty',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'missing.counter',
      aggregation: 'rate_per_sec'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx app isolation traces',
    appId: 'fx_b',
    panel: makePanel({
      source: 'traces',
      visualization: 'stat',
      measure: 'count',
      groupBy: 'service'
    }),
    start: FIXTURE_START,
    end: FIXTURE_END
  },
  {
    name: 'fx text visualization',
    appId: 'fx_a',
    panel: makePanel({ visualization: 'text', text: 'Runbook note' }),
    start: FIXTURE_START,
    end: FIXTURE_END
  }
];

const perfScenarios: PanelScenario[] = [
  {
    name: 'traces ts count by endpoint (200 groups)',
    appId: 'bench',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'server',
      measure: 'count',
      groupBy: 'endpoint'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'traces ts count by endpoint high-card (600 groups)',
    appId: 'bench_hi',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'server',
      measure: 'count',
      groupBy: 'endpoint'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'traces ts error_rate by service (120 groups)',
    appId: 'bench',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'server',
      measure: 'error_rate',
      groupBy: 'service'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'traces ts duration avg by service (120 groups)',
    appId: 'bench',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      measure: 'duration',
      aggregation: 'avg',
      groupBy: 'service'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'traces ts duration p95 by service (120 groups)',
    appId: 'bench',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      measure: 'duration',
      aggregation: 'p95',
      groupBy: 'service'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'traces ts ai total_tokens by model (40 groups)',
    appId: 'bench',
    panel: makePanel({
      source: 'traces',
      visualization: 'time_series',
      traceScope: 'ai',
      measure: 'total_tokens',
      groupBy: 'model'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'traces stat count with previous window',
    appId: 'bench',
    panel: makePanel({
      source: 'traces',
      visualization: 'stat',
      measure: 'count',
      groupBy: 'service'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'traces donut count by service (120 groups)',
    appId: 'bench',
    panel: makePanel({
      source: 'traces',
      visualization: 'donut',
      measure: 'count',
      groupBy: 'service'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'logs ts error_rate by service (60 groups)',
    appId: 'bench',
    panel: makePanel({
      source: 'logs',
      visualization: 'time_series',
      measure: 'error_rate',
      groupBy: 'service'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'metrics ts cpu_busy avg by host (80 hosts)',
    appId: 'bench',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'system.cpu.utilization',
      metricState: 'idle',
      metricTransform: 'cpu_busy',
      aggregation: 'avg',
      groupBy: 'host'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'metrics ts histogram p95 by host (40 hosts)',
    appId: 'bench',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'bench.hist',
      aggregation: 'p95',
      groupBy: 'host'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'metrics ts rate_per_sec cumulative by host (80 hosts / 240 streams)',
    appId: 'bench',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'bench.net',
      aggregation: 'rate_per_sec',
      groupBy: 'host',
      unit: 'bytes/s'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'metrics stat rate_per_sec cumulative by host',
    appId: 'bench',
    panel: makePanel({
      source: 'metrics',
      visualization: 'stat',
      measure: 'value',
      metricName: 'bench.net',
      aggregation: 'rate_per_sec',
      groupBy: 'host',
      unit: 'bytes/s'
    }),
    start: BENCH_START,
    end: BENCH_END
  },
  {
    name: 'metrics ts rate_per_sec delta by host (40 hosts / 80 streams)',
    appId: 'bench',
    panel: makePanel({
      source: 'metrics',
      visualization: 'time_series',
      measure: 'value',
      metricName: 'bench.delta',
      aggregation: 'rate_per_sec',
      groupBy: 'host'
    }),
    start: BENCH_START,
    end: BENCH_END
  }
];

const throughputScenarios = [
  'traces ts count by endpoint high-card (600 groups)',
  'traces ts duration p95 by service (120 groups)',
  'metrics ts histogram p95 by host (40 hosts)',
  'metrics ts rate_per_sec cumulative by host (80 hosts / 240 streams)'
];

const seedFixtures = async (client: ClickHouse) => {
  // fx_a (current + previous hour) and fx_b (app isolation)
  await client.command({
    query: `
      INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, service_name, deployment_environment, status_code)
      SELECT
        concat('fx_t_', toString(number)),
        if(number < 12, 'fx_a', 'fx_b'),
        toDateTime64('2026-11-19 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        concat('tr_', toString(number)),
        concat('sp_', toString(number)),
        'GET /',
        2,
        if(number < 8,
          toDateTime64('2026-11-19 00:05:00', 3) + toIntervalMinute(number * 5),
          if(number < 12,
            toDateTime64('2026-11-18 23:10:00', 3) + toIntervalMinute((number - 8) * 10),
            toDateTime64('2026-11-19 00:15:00', 3) + toIntervalMinute((number - 12) * 5)
          )
        ),
        toDateTime64('2026-11-19 00:05:01', 3),
        toInt64((number + 1) * 100_000_000),
        if(number % 3 = 0, 'api', if(number % 3 = 1, 'worker', 'billing')),
        'production',
        if(number % 4 = 0, 2, 1)
      FROM numbers(16)
    `
  });

  // fx_cov: 12 services with strictly distinct counts so top-8 tie order is deterministic
  await client.command({
    query: `
      INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, service_name, deployment_environment, status_code)
      SELECT
        concat('fx_cov_', toString(svc), '_', toString(idx)),
        'fx_cov',
        toDateTime64('2026-11-19 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        concat('tr_cov_', toString(svc), '_', toString(idx)),
        concat('sp_cov_', toString(svc), '_', toString(idx)),
        'GET /cov',
        2,
        toDateTime64('2026-11-19 00:01:00', 3) + toIntervalMinute((svc * 3 + idx) % 55),
        toDateTime64('2026-11-19 00:02:00', 3),
        toInt64(10_000_000),
        concat('svc-', lpad(toString(svc), 2, '0')),
        'production',
        1
      FROM (
        SELECT number + 1 AS svc, arrayJoin(range(number + 1)) AS idx
        FROM numbers(12)
      )
    `
  });

  // fx_http: server + client spans, 200/404/503, route + legacy attrs
  await client.command({
    query: `
      INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, status_code, service_name, deployment_environment, span_attributes)
      SELECT
        concat('fx_http_', toString(number)),
        'fx_http',
        toDateTime64('2026-11-19 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        'tr_http',
        toString(number),
        'request',
        if(number = 5, 3, 2),
        toDateTime64('2026-11-19 00:05:00', 3) + toIntervalMinute(number * 7),
        toDateTime64('2026-11-19 00:05:01', 3),
        toInt64((number + 1) * 10_000_000),
        if(number = 3, 2, 0),
        'api',
        'production',
        map(
          'http.request.method', 'GET',
          'http.route', if(number % 2 = 0, '/orders', '/checkout'),
          'http.response.status_code', if(number = 1, '503', if(number = 2, '404', '200'))
        )
      FROM numbers(6)
    `
  });

  // fx_ai: normal AI spans, zero-output span, missing-usage span, unrelated span
  await client.command({
    query: `
      INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, status_code, service_name, deployment_environment, span_attributes)
      SELECT
        concat('fx_ai_', toString(number)),
        'fx_ai',
        toDateTime64('2026-11-19 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        'tr_ai',
        toString(number),
        'call',
        3,
        toDateTime64('2026-11-19 00:05:00', 3) + toIntervalMinute(number * 8),
        toDateTime64('2026-11-19 00:05:01', 3),
        toInt64((number + 1) * 20_000_000),
        if(number = 1, 2, 0),
        'ai-gateway',
        'production',
        multiIf(
          number < 2, map('gen_ai.request.model', 'model-a', 'gen_ai.provider.name', 'provider-a', 'gen_ai.usage.input_tokens', '100', 'gen_ai.usage.output_tokens', '25'),
          number = 2, map('gen_ai.response.model', 'model-b', 'gen_ai.provider.name', 'provider-b', 'gen_ai.usage.input_tokens', '200', 'gen_ai.usage.output_tokens', '50', 'gen_ai.usage.total_tokens', '250'),
          number = 3, map('gen_ai.request.model', 'zero-output', 'gen_ai.provider.name', 'provider-a', 'gen_ai.usage.input_tokens', '100', 'gen_ai.usage.output_tokens', '0'),
          number = 4, map('gen_ai.request.model', 'missing-usage', 'gen_ai.provider.name', 'provider-a'),
          map('http.route', '/health')
        )
      FROM numbers(6)
    `
  });

  // fx_a logs
  await client.command({
    query: `
      INSERT INTO logs_raw (id, app_id, received_at, expires_at, timestamp, observed_timestamp, body, severity_number, severity_text, service_name, deployment_environment)
      SELECT
        concat('fx_log_', toString(number)),
        'fx_a',
        toDateTime64('2026-11-19 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        toDateTime64('2026-11-19 00:02:00', 3) + toIntervalMinute(number * 4),
        toDateTime64('2026-11-19 00:02:00', 3),
        concat('Log message ', toString(number)),
        [5, 9, 13, 17, 21, 9, 17, 9, 13, 9][(number % 10) + 1],
        ['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL', 'INFO', 'ERROR', 'INFO', 'WARN', 'INFO'][(number % 10) + 1],
        if(number % 2 = 0, 'api', 'worker'),
        if(number % 3 = 0, 'staging', 'production')
      FROM numbers(10)
    `
  });

  // fx_m metrics: cpu, memory, sum, histogram, gauge, cumulative counter with reset (+prev hour), delta counter, conflicting units across hosts
  await client.command({
    query: `
      INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, start_time, metric_name, metric_type, metric_unit, value_double, service_name, deployment_environment, host_id, host_name, is_monotonic, aggregation_temporality, attributes, histogram_count, histogram_sum, histogram_min, histogram_max)
      VALUES
        ('m_cpu_1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'system.cpu.utilization', 'gauge', '1', 0.8, 'api', 'production', 'h1', 'host-a', false, '', map('state', 'idle'), NULL, NULL, NULL, NULL),
        ('m_cpu_2', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:20:00', '2026-11-19 00:00:00', 'system.cpu.utilization', 'gauge', '1', 0.6, 'api', 'production', 'h1', 'host-a', false, '', map('state', 'idle'), NULL, NULL, NULL, NULL),
        ('m_cpu_3', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:20:00', '2026-11-19 00:00:00', 'system.cpu.utilization', 'gauge', '1', 0.2, 'api', 'production', 'h1', 'host-a', false, '', map('state', 'user'), NULL, NULL, NULL, NULL),
        ('m_mem_1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'system.memory.utilization', 'gauge', '1', 0.55, 'api', 'production', 'h1', 'host-a', false, '', map('state', 'used'), NULL, NULL, NULL, NULL),
        ('m_mem_2', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:30:00', '2026-11-19 00:00:00', 'system.memory.utilization', 'gauge', '1', 0.72, 'api', 'production', 'h2', 'host-b', false, '', map('state', 'used'), NULL, NULL, NULL, NULL),
        ('m_sum_1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'app.bytes', 'sum', 'By', 1024, 'api', 'production', 'h1', 'host-a', true, 'delta', map(), NULL, NULL, NULL, NULL),
        ('m_sum_2', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:25:00', '2026-11-19 00:00:00', 'app.bytes', 'sum', 'By', 2048, 'worker', 'production', 'h2', 'host-b', true, 'delta', map(), NULL, NULL, NULL, NULL),
        ('m_hist_1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'http.duration', 'histogram', 'ms', NULL, 'api', 'production', 'h1', 'host-a', false, 'delta', map(), 4, 400, 50, 180),
        ('m_hist_2', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:25:00', '2026-11-19 00:00:00', 'http.duration', 'histogram', 'ms', NULL, 'api', 'production', 'h1', 'host-a', false, 'delta', map(), 6, 1200, 100, 320),
        ('m_hist_3', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:35:00', '2026-11-19 00:00:00', 'http.duration', 'histogram', 'ms', NULL, 'worker', 'production', 'h2', 'host-b', false, 'delta', map(), 2, 1000, 400, 600),
        ('m_q_1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'queue.depth', 'gauge', '1', 10, 'api', 'production', 'h1', 'host-a', false, '', map(), NULL, NULL, NULL, NULL),
        ('m_q_2', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:20:00', '2026-11-19 00:00:00', 'queue.depth', 'gauge', '1', 35, 'api', 'production', 'h1', 'host-a', false, '', map(), NULL, NULL, NULL, NULL),
        ('m_q_3', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:30:00', '2026-11-19 00:00:00', 'queue.depth', 'gauge', '1', 90, 'api', 'production', 'h1', 'host-a', false, '', map(), NULL, NULL, NULL, NULL),
        ('m_net_p0', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-18 23:20:00', '2026-11-18 23:00:00', 'system.network.io', 'sum', 'By', 50, 'api', 'production', 'h1', 'host-a', true, 'cumulative', map('device', 'eth0'), NULL, NULL, NULL, NULL),
        ('m_net_p1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-18 23:21:00', '2026-11-18 23:00:00', 'system.network.io', 'sum', 'By', 110, 'api', 'production', 'h1', 'host-a', true, 'cumulative', map('device', 'eth0'), NULL, NULL, NULL, NULL),
        ('m_net_0', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'system.network.io', 'sum', 'By', 100, 'api', 'production', 'h1', 'host-a', true, 'cumulative', map('device', 'eth0'), NULL, NULL, NULL, NULL),
        ('m_net_1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:11:00', '2026-11-19 00:00:00', 'system.network.io', 'sum', 'By', 160, 'api', 'production', 'h1', 'host-a', true, 'cumulative', map('device', 'eth0'), NULL, NULL, NULL, NULL),
        ('m_net_2', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:12:00', '2026-11-19 00:00:00', 'system.network.io', 'sum', 'By', 30, 'api', 'production', 'h1', 'host-a', true, 'cumulative', map('device', 'eth0'), NULL, NULL, NULL, NULL),
        ('m_net_3', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'system.network.io', 'sum', 'By', 1000, 'api', 'production', 'h1', 'host-a', true, 'cumulative', map('device', 'eth1'), NULL, NULL, NULL, NULL),
        ('m_net_4', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:11:00', '2026-11-19 00:00:00', 'system.network.io', 'sum', 'By', 1120, 'api', 'production', 'h1', 'host-a', true, 'cumulative', map('device', 'eth1'), NULL, NULL, NULL, NULL),
        ('m_net_5', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:12:00', '2026-11-19 00:00:00', 'system.network.io', 'sum', 'By', 1240, 'api', 'production', 'h1', 'host-a', true, 'cumulative', map('device', 'eth1'), NULL, NULL, NULL, NULL),
        ('m_del_0', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:09:00', 'delta.io', 'sum', 'By', 600, 'api', 'production', 'h1', 'host-delta', true, 'delta', map(), NULL, NULL, NULL, NULL),
        ('m_del_1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:11:00', '2026-11-19 00:10:00', 'delta.io', 'sum', 'By', 600, 'api', 'production', 'h1', 'host-delta', true, 'delta', map(), NULL, NULL, NULL, NULL),
        ('m_del_bad', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:12:00', '2026-11-19 00:11:00', 'delta.io', 'sum', 'By', 99999, 'api', 'production', 'h2', 'invalid-gauge', false, 'delta', map(), NULL, NULL, NULL, NULL),
        ('m_conf_1', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'conflict.unit', 'gauge', 'ms', 10, 'api', 'production', 'h1', 'host-a', false, '', map(), NULL, NULL, NULL, NULL),
        ('m_conf_2', 'fx_m', '2026-11-19 00:00:00', '2036-01-01 00:00:00', '2026-11-19 00:10:00', '2026-11-19 00:00:00', 'conflict.unit', 'gauge', 's', 20, 'api', 'production', 'h2', 'host-b', false, '', map(), NULL, NULL, NULL, NULL)
    `
  });
};

const seedBench = async (client: ClickHouse) => {
  // 400,000 traces over 2h for 'bench': 120 services, 200 endpoints, 40 AI models, skewed distribution so top-8 has no arbitrary ties
  await client.command({
    query: `
      INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, status_code, service_name, deployment_environment, span_attributes)
      SELECT
        concat('bt_', toString(number)),
        'bench',
        toDateTime64('2026-11-20 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        concat('btr_', toString(number)),
        concat('bsp_', toString(number)),
        'http.request',
        if(number % 5 = 4, 3, 2),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(number * 18),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(number * 18 + 20),
        toInt64((5 + ((number * 37 + (number % 120) * 19) % 950)) * 1_000_000),
        if(number % 23 = 0, 2, 1),
        concat('svc-', lpad(toString(
          if(number % 10 < 4, number % 10, 10 + (number % 110))
        ), 3, '0')),
        if(number % 4 = 0, 'staging', 'production'),
        if(
          number % 5 = 4,
          map(
            'gen_ai.request.model', concat('model-', lpad(toString(if(number % 12 < 5, number % 8, 8 + (number % 32))), 2, '0')),
            'gen_ai.provider.name', concat('provider-', toString(number % 8)),
            'gen_ai.usage.input_tokens', toString(50 + (number % 400)),
            'gen_ai.usage.output_tokens', toString(10 + (number % 150))
          ),
          map(
            'http.request.method', if(number % 3 = 0, 'POST', 'GET'),
            'http.route', concat('/api/v1/route-', lpad(toString(
              if(number % 10 < 4, number % 10, 10 + (number % 190))
            ), 3, '0')),
            'http.response.status_code', if(number % 29 = 0, '503', if(number % 13 = 0, '404', '200'))
          )
        )
      FROM numbers(400000)
    `
  });

  // 360,000 traces over 2h for 'bench_hi': 600 distinct endpoints (600 * 60 = 36,000 bucket rows in old code, safely < 48,000!)
  await client.command({
    query: `
      INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, status_code, service_name, deployment_environment, span_attributes)
      SELECT
        concat('bhi_', toString(number)),
        'bench_hi',
        toDateTime64('2026-11-20 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        concat('bhitr_', toString(number)),
        concat('bhisp_', toString(number)),
        'http.request',
        2,
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(number * 20),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(number * 20 + 10),
        toInt64((10 + (number % 500)) * 1_000_000),
        if(number % 31 = 0, 2, 1),
        concat('svc-', lpad(toString(number % 60), 2, '0')),
        'production',
        map(
          'http.request.method', 'GET',
          'http.route', concat('/r/', lpad(toString(
            if(number % 20 < 8, number % 10, 10 + (number % 590))
          ), 3, '0')),
          'http.response.status_code', if(number % 31 = 0, '500', '200')
        )
      FROM numbers(360000)
    `
  });

  // 360,000 logs over 2h for 'bench': 60 services
  await client.command({
    query: `
      INSERT INTO logs_raw (id, app_id, received_at, expires_at, timestamp, observed_timestamp, body, severity_number, severity_text, service_name, deployment_environment)
      SELECT
        concat('bl_', toString(number)),
        'bench',
        toDateTime64('2026-11-20 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(number * 20),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(number * 20),
        'Request processed',
        multiIf(number % 37 = 0, 21, number % 11 = 0, 17, number % 5 = 0, 13, 9),
        multiIf(number % 37 = 0, 'FATAL', number % 11 = 0, 'ERROR', number % 5 = 0, 'WARN', 'INFO'),
        concat('svc-', lpad(toString(if(number % 10 < 4, number % 10, 10 + (number % 50))), 2, '0')),
        'production'
      FROM numbers(360000)
    `
  });

  // 240,000 cpu gauge rows over 2h (80 hosts x 2 states x 1500 samples)
  await client.command({
    query: `
      INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, start_time, metric_name, metric_type, metric_unit, value_double, service_name, deployment_environment, host_id, host_name, is_monotonic, aggregation_temporality, attributes)
      SELECT
        concat('bcpu_', toString(number)),
        'bench',
        toDateTime64('2026-11-20 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(intDiv(number, 160) * 4800),
        toDateTime64('2026-11-20 00:00:00', 3),
        'system.cpu.utilization',
        'gauge',
        '1',
        0.15 + ((number % 80) * 0.008) + ((intDiv(number, 160) % 10) * 0.01),
        'host-agent',
        'production',
        concat('hid-', toString(number % 80)),
        concat('host-', lpad(toString(number % 80), 3, '0')),
        false,
        '',
        map('state', if(intDiv(number % 160, 80) = 0, 'idle', 'user'))
      FROM numbers(240000)
    `
  });

  // 160,000 histogram rows over 2h (40 hosts x 4000 samples)
  await client.command({
    query: `
      INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, start_time, metric_name, metric_type, metric_unit, service_name, deployment_environment, host_id, host_name, is_monotonic, aggregation_temporality, histogram_count, histogram_sum, histogram_min, histogram_max)
      SELECT
        concat('bhist_', toString(number)),
        'bench',
        toDateTime64('2026-11-20 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(intDiv(number, 40) * 1800),
        toDateTime64('2026-11-20 00:00:00', 3),
        'bench.hist',
        'histogram',
        'ms',
        'api',
        'production',
        concat('hid-', toString(number % 40)),
        concat('host-', lpad(toString(number % 40), 3, '0')),
        false,
        'delta',
        toUInt64(2 + (number % 5)),
        toFloat64(100 + (number % 40) * 15 + (number % 97)),
        toFloat64(10 + (number % 20)),
        toFloat64(80 + (number % 40) * 12 + (number % 150))
      FROM numbers(160000)
    `
  });

  // 240,000 cumulative counter rows over 2h (80 hosts x 3 devices = 240 streams x 1000 samples, with periodic resets)
  await client.command({
    query: `
      INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, start_time, metric_name, metric_type, metric_unit, value_double, service_name, deployment_environment, host_id, host_name, is_monotonic, aggregation_temporality, attributes)
      SELECT
        concat('bnet_', toString(number)),
        'bench',
        toDateTime64('2026-11-20 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(intDiv(number, 240) * 7200),
        toDateTime64('2026-11-20 00:00:00', 3),
        'bench.net',
        'sum',
        'By',
        toFloat64(((intDiv(number, 240) % 250) + 1) * (100 + (number % 80) * 7 + (intDiv(number % 240, 80) * 13))),
        'host-agent',
        'production',
        concat('hid-', toString(number % 80)),
        concat('host-', lpad(toString(number % 80), 3, '0')),
        true,
        'cumulative',
        map('device', concat('eth', toString(intDiv(number % 240, 80))))
      FROM numbers(240000)
    `
  });

  // 120,000 delta counter rows over 2h (40 hosts x 2 devices = 80 streams x 1500 samples)
  await client.command({
    query: `
      INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, start_time, metric_name, metric_type, metric_unit, value_double, service_name, deployment_environment, host_id, host_name, is_monotonic, aggregation_temporality, attributes)
      SELECT
        concat('bdel_', toString(number)),
        'bench',
        toDateTime64('2026-11-20 00:00:00', 3),
        toDateTime64('2036-01-01 00:00:00', 3),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond((intDiv(number, 80) + 1) * 4800),
        toDateTime64('2026-11-20 00:00:00', 3) + toIntervalMillisecond(intDiv(number, 80) * 4800),
        'bench.delta',
        'sum',
        'By',
        toFloat64(500 + (number % 40) * 25 + intDiv(number % 80, 40) * 50),
        'host-agent',
        'production',
        concat('hid-', toString(number % 40)),
        concat('host-', lpad(toString(number % 40), 3, '0')),
        true,
        'delta',
        map('device', concat('eth', toString(intDiv(number % 80, 40))))
      FROM numbers(120000)
    `
  });

  await client.command({ query: 'OPTIMIZE TABLE traces_raw FINAL' });
  await client.command({ query: 'OPTIMIZE TABLE logs_raw FINAL' });
  await client.command({ query: 'OPTIMIZE TABLE metrics_raw FINAL' });
};

const runDashboardPanelsSuite = async (options: DashboardPanelsOptions) => {
  const outDir = options.outDir ?? suiteRunsDir('dashboard-panels');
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
  const runPerf = options.profile !== 'fixtures';
  const movingWarmWindows = !options.fixedWarm;
  const noConditionCache = options.noConditionCache ?? true;
  const warmup = options.warmup ?? (isSmoke ? 1 : 2);
  const samples = options.samples ?? (isSmoke ? 3 : 7);
  const coldSamples = options.coldSamples ?? (isSmoke ? 1 : 3);
  const concurrency = options.concurrency ?? (isSmoke ? 4 : 8);
  const concurrencyRounds = options.concurrencyRounds ?? (isSmoke ? 1 : 3);

  const selectedPerf = options.only
    ? perfScenarios.filter((s) => s.name.toLowerCase().includes(options.only!.toLowerCase()))
    : perfScenarios;
  if (runPerf && options.only && selectedPerf.length === 0) {
    throw new Error(`No perf scenarios matched --only '${options.only}'.`);
  }

  return withDisposableClickHouse(
    { image: options.image, noConditionCache, debugFilter: options.debug },
    async ({ client, tagged, version, image }) => {
      const seedStart = performance.now();
      await seedFixtures(client);
      if (runPerf) {
        await seedBench(client);
      }
      console.log(
        `[dashboard-panels] ClickHouse ${version} seeded (profile=${options.profile}) in ${((performance.now() - seedStart) / 1000).toFixed(1)}s`
      );

      const getPanelData = createGetPanelData({
        db: {} as never,
        clickhouse: tagged,
        logger: createBenchmarkLogger(options.verbose)
      });

      const execute = async (scenario: PanelScenario, tag: string) => {
        const startedAt = performance.now();
        let failed = false;
        let result: unknown = null;
        let calls = 0;
        try {
          const traced = await traceRequest(tag, () =>
            getPanelData(
              {
                panel: scenario.panel,
                timeRange: 'last_hour',
                time: {
                  kind: 'range',
                  start: scenario.start,
                  end: scenario.end
                }
              },
              { appId: scenario.appId }
            )
          );
          result = traced.value;
          calls = traced.calls;
        } catch {
          failed = true;
        }
        return {
          result,
          calls,
          ms: performance.now() - startedAt,
          failed
        };
      };

      const outputs: Record<string, unknown> = {};
      const unstable: string[] = [];
      let performanceFailures = 0;

      // Exactness checks (all fixtures + selected perf scenarios on fixed window)
      const checkScenarios = runPerf ? [...fixtureScenarios, ...selectedPerf] : fixtureScenarios;
      for (const scenario of checkScenarios) {
        const first = await execute(scenario, `${label}|check|${scenario.name}|0`);
        const again = await execute(scenario, `${label}|check|${scenario.name}|1`);
        const canonFirst = canonicalPanelResult(first.result);
        const canonAgain = canonicalPanelResult(again.result);
        if (JSON.stringify(canonFirst) !== JSON.stringify(canonAgain)) {
          unstable.push(scenario.name);
        }
        outputs[scenario.name] = canonFirst;
      }

      const perfResults: Record<string, Record<string, unknown>> = {};
      if (runPerf) {
        for (const scenario of selectedPerf) {
          const coldTimes: number[] = [];
          for (let i = 0; i < coldSamples; i++) {
            await dropClickHouseCaches(client);
            const sample = await execute(scenario, `${label}|cold|${scenario.name}|${i}`);
            coldTimes.push(sample.ms);
            if (sample.failed) performanceFailures++;
          }

          for (let i = 0; i < warmup; i++) {
            const target = movingWarmWindows ? shiftScenario(scenario, (i + 1) * 1_013) : scenario;
            const sample = await execute(target, `${label}|warmup|${scenario.name}|${i}`);
            if (sample.failed) performanceFailures++;
          }

          const warmTimes: number[] = [];
          let queries = 0;
          for (let i = 0; i < samples; i++) {
            const target = movingWarmWindows
              ? shiftScenario(scenario, (warmup + i + 1) * 1_013)
              : scenario;
            const sample = await execute(target, `${label}|warm|${scenario.name}|${i}`);
            warmTimes.push(sample.ms);
            queries = sample.calls;
            if (sample.failed) performanceFailures++;
          }

          let throughput: unknown = null;
          if (concurrency > 1 && throughputScenarios.includes(scenario.name)) {
            const latencies: number[] = [];
            const startedAt = performance.now();
            let failures = 0;
            for (let round = 0; round < concurrencyRounds; round++) {
              const batch = await Promise.all(
                Array.from({ length: concurrency }, (_, index) =>
                  execute(
                    movingWarmWindows
                      ? shiftScenario(scenario, (round * concurrency + index + 1) * 1_013)
                      : scenario,
                    `${label}|conc|${scenario.name}|${round}-${index}`
                  )
                )
              );
              latencies.push(...batch.map((s) => s.ms));
              failures += batch.filter((s) => s.failed).length;
            }
            performanceFailures += failures;
            const seconds = (performance.now() - startedAt) / 1000;
            throughput = {
              concurrency,
              requests: latencies.length,
              failures,
              successfulRequestsPerSecond: +((latencies.length - failures) / seconds).toFixed(2),
              requestsPerSecond: +(latencies.length / seconds).toFixed(2),
              latency: stats(latencies)
            };
          }

          const warmStats = stats(warmTimes);
          perfResults[scenario.name] = {
            appId: scenario.appId,
            queries,
            warm: warmStats,
            cold: stats(coldTimes),
            throughput
          };
          console.log(
            `[dashboard-panels] ${scenario.name}: queries=${queries}, warm median=${warmStats?.median}ms`
          );
        }

        await client.command({ query: 'SYSTEM FLUSH LOGS' });
        const log = await (
          await client.query({
            format: 'JSONEachRow',
            query: `
              SELECT
                splitByChar('|', log_comment)[2] AS mode,
                splitByChar('|', log_comment)[3] AS scenario,
                log_comment,
                count() AS queries,
                sum(read_rows) AS read_rows,
                sum(read_bytes) AS read_bytes,
                sum(result_rows) AS result_rows,
                sum(result_bytes) AS result_bytes,
                max(memory_usage) AS max_query_memory,
                sum(memory_usage) AS sum_query_memory,
                sum(query_duration_ms) AS server_ms,
                sum(ProfileEvents['UserTimeMicroseconds'] + ProfileEvents['SystemTimeMicroseconds']) AS cpu_us
              FROM system.query_log
              WHERE type = 'QueryFinish'
                AND startsWith(log_comment, '${label}|')
                AND splitByChar('|', log_comment)[2] IN ('cold', 'warm', 'conc')
              GROUP BY log_comment
              ORDER BY log_comment
            `
          })
        ).json<{
          mode: string;
          scenario: string;
          queries: string;
          read_rows: string;
          read_bytes: string;
          result_rows: string;
          result_bytes: string;
          max_query_memory: string;
          sum_query_memory: string;
          server_ms: string;
          cpu_us: string;
        }>();

        for (const [name, entry] of Object.entries(perfResults)) {
          for (const mode of ['warm', 'cold', 'conc']) {
            const rows = log.filter((row) => row.scenario === name && row.mode === mode);
            if (!rows.length) continue;
            const median = (key: keyof (typeof rows)[number]) =>
              [...rows.map((row) => Number(row[key]))].sort((a, b) => a - b)[
                Math.floor(rows.length / 2)
              ];
            entry[`${mode}Server`] = {
              requests: rows.length,
              queries: median('queries'),
              readRows: median('read_rows'),
              readBytes: median('read_bytes'),
              resultRows: median('result_rows'),
              resultBytes: median('result_bytes'),
              maxQueryMemory: median('max_query_memory'),
              sumQueryMemory: median('sum_query_memory'),
              serverMs: median('server_ms'),
              cpuMs: +(median('cpu_us') / 1000).toFixed(2)
            };
          }
        }

        const errors = await (
          await client.query({
            format: 'JSONEachRow',
            query: `SELECT log_comment, exception FROM system.query_log WHERE type != 'QueryFinish' AND type != 'QueryStart' AND startsWith(log_comment, '${label}|') LIMIT 5`
          })
        ).json();
        if (errors.length) {
          console.error('[dashboard-panels] ClickHouse query errors:', errors);
          performanceFailures += errors.length;
        }
      }

      await writeJson(resolve(outDir, `${label}.outputs.json`), outputs);

      let mismatched: string[] = [];
      let diffDiagnostics: Record<
        string,
        { structural: number; numeric: number; maxRelDiff: number }
      > = {};
      let missing: string[] = [];
      let extra: string[] = [];
      if (compare) {
        const baseline = await readJson<Record<string, unknown>>(
          resolve(outDir, `${compare}.outputs.json`)
        );
        const comparison = comparePanelOutputs(baseline, outputs);
        mismatched = comparison.mismatched;
        diffDiagnostics = comparison.diffDiagnostics;
        missing = comparison.missing;
        extra = comparison.extra;
        await writeJson(resolve(outDir, `${label}.output-comparison.json`), {
          against: compare,
          scenarios: comparison.scenarios,
          mismatched,
          diffDiagnostics,
          missing,
          extra,
          unstable
        });
      }

      const summaryPath = resolve(outDir, `${label}.json`);
      await writeJson(summaryPath, {
        suite: 'dashboard-panels',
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
        coldSamples,
        concurrency,
        concurrencyRounds,
        movingWarmWindows,
        conditionCacheDisabled: noConditionCache,
        performanceFailures,
        unstable,
        mismatched,
        diffDiagnostics,
        missing,
        extra,
        perf: perfResults
      });

      const ok =
        performanceFailures === 0 &&
        unstable.length === 0 &&
        mismatched.length === 0 &&
        missing.length === 0 &&
        extra.length === 0;
      console.log(
        `[dashboard-panels] wrote ${summaryPath} (ok=${ok}, checked=${checkScenarios.length}, perf=${Object.keys(perfResults).length}, unstable=${unstable.length}, mismatched=${mismatched.length}, failures=${performanceFailures})`
      );
      return { ok, summaryPath };
    }
  );
};

export { runDashboardPanelsSuite, type DashboardPanelsOptions, type DashboardPanelsProfile };
