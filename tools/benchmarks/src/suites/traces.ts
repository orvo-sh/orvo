import { resolve } from 'node:path';

import { TracesService } from '$lib/server/services/traces';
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

type TracesProfile = 'full' | 'smoke' | 'fixtures';

type TracesOptions = {
  label: string;
  profile: TracesProfile;
  overwrite?: boolean;
  compare?: string;
  image?: string;
  only?: string;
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

type Method =
  | 'getTraces'
  | 'getTraceMetrics'
  | 'getTraceServiceSummary'
  | 'getTraceSummary'
  | 'getTracesTrend'
  | 'getTotalTraces';

type Scenario = {
  name: string;
  appId: string;
  method: Method;
  input: Record<string, unknown>;
  // getTraces only: follow nextCursor for every page (correctness) or skip to page N (perf).
  walk?: boolean;
  page?: number;
};

const range = (start: string, end: string) => ({ kind: 'range' as const, start, end });

// Fixture window: adversarial cases for exact list, pagination and chart semantics.
const FX = 'fx';
const FX_OTHER = 'fx-other';
const fxStart = '2026-11-19T10:00:00.000Z';
const fxEnd = '2026-11-19T10:10:00.000Z';
const fxTime = range(fxStart, fxEnd);

// Bench data: 7 days of realistic traces (1-12 spans each) plus a noisy neighbour app.
const BENCH = 'bench';
const NOISE = 'noise';
const benchStart = '2026-11-13T00:00:00.000Z';
const benchEnd = '2026-11-20T00:00:00.000Z';
const bench1h = range('2026-11-19T23:00:00.000Z', benchEnd);
const bench24h = range('2026-11-19T00:00:00.000Z', benchEnd);
const bench7d = range(benchStart, benchEnd);

const profileTraces = { full: 700_000, smoke: 70_000, fixtures: 0 } as const;

const fxSpanTime = (ms: number) =>
  new Date(Date.parse(fxStart) + ms).toISOString().replace('T', ' ').replace('Z', '');

type FixtureSpan = {
  app?: string;
  trace: string;
  span: string;
  parent?: string;
  name: string;
  at: number;
  ms: number;
  status?: number;
  service?: string;
  env?: string;
  envAttr?: string;
  scope?: string;
  key?: string;
  kind?: number;
  attrs?: Record<string, string>;
  message?: string;
};

const fixtureRow = (span: FixtureSpan) => ({
  id: `${span.app ?? FX}-${span.trace}-${span.span}`,
  app_id: span.app ?? FX,
  ingestion_key_id: span.key ?? 'key-a',
  received_at: fxSpanTime(0),
  expires_at: '2036-01-01 00:00:00',
  trace_id: span.trace,
  span_id: span.span,
  parent_span_id: span.parent ?? '',
  trace_state: '',
  name: span.name,
  kind: span.kind ?? 1,
  start_time: fxSpanTime(span.at),
  end_time: fxSpanTime(span.at + span.ms),
  duration_ns: span.ms * 1_000_000,
  status_code: span.status ?? 0,
  status_message: span.message ?? '',
  resource_attributes: span.envAttr
    ? { 'deployment.environment.name': span.envAttr, 'service.version': '1.2.3' }
    : { 'service.version': '1.0.0' },
  scope_attributes: {},
  span_attributes: span.attrs ?? {},
  resource_schema_url: '',
  scope_name: span.scope ?? 'scope-a',
  scope_version: '1.0',
  scope_schema_url: '',
  events_json: '[]',
  links_json: '[]',
  service_name: span.service ?? 'checkout',
  deployment_environment: span.env ?? 'production'
});

const hexId = (index: number, width: number) => index.toString(16).padStart(width, '0');
const tid = (index: number) => hexId(index, 32);

// Deterministic adversarial fixture: duplicated sort keys, roots that are not the earliest
// span, missing roots, zero-id parents, spans outside the window, error children, mixed
// environments, colliding trace ids in another app, and spans that arrive in a later part.
const fixtureSpans = () => {
  const initial: FixtureSpan[] = [];
  const late: FixtureSpan[] = [];
  for (let index = 1; index <= 36; index++) {
    const trace = tid(index);
    // Groups of three traces share the same start, duration and span count.
    const at = 1_000 + Math.floor((index - 1) / 3) * 7_000;
    const rootMs = 50 + (Math.floor((index - 1) / 2) % 6) * 100;
    const children = index % 4;
    const service = ['checkout', 'payments', 'search'][index % 3];
    const env = ['production', 'staging', ''][index % 3];
    const rootParent =
      index % 5 === 0 ? '0000000000000000' : index % 11 === 0 ? 'ffffffffffffffff' : '';
    const httpRoot = index % 6 === 0;
    initial.push({
      trace,
      span: hexId(index * 100, 16),
      parent: rootParent,
      name: httpRoot ? 'GET' : `op-${index % 7}`,
      at,
      ms: rootMs,
      service,
      env,
      envAttr: env === '' ? 'canary' : undefined,
      scope: index % 2 ? 'scope-a' : 'scope-b',
      key: index % 4 === 0 ? 'key-b' : 'key-a',
      kind: index % 8 === 0 ? 5 : 2,
      attrs: httpRoot
        ? { 'http.route': `/orders/${index % 3}`, 'http.request.method': 'GET' }
        : { tier: index % 2 ? 'gold' : 'free' }
    });
    for (let child = 1; child <= children; child++) {
      initial.push({
        trace,
        span: hexId(index * 100 + child, 16),
        parent: hexId(index * 100, 16),
        // The first child of every ninth trace starts before its root.
        name: child % 2 ? 'SELECT orders' : 'HTTP GET',
        at: index % 9 === 0 && child === 1 ? at - 3 : at + child * 2,
        ms: 10 + child * (index % 3 === 0 ? 400 : 5),
        status: index % 7 === 0 && child === children ? 2 : 0,
        message: index % 7 === 0 && child === children ? 'timeout' : '',
        service: child % 2 ? 'postgres-client' : service,
        env,
        kind: child % 2 ? 3 : 1,
        attrs: child % 2 ? { 'db.system': 'postgresql', 'server.address': `db-${index % 2}` } : {}
      });
    }
  }
  // A child outside the window does not count toward its trace.
  initial.push({
    trace: tid(2),
    span: hexId(9_001, 16),
    parent: hexId(200, 16),
    name: 'before window',
    at: -10,
    ms: 5
  });
  // A trace with no root span (every span has a parent outside the window).
  initial.push({
    trace: tid(40),
    span: hexId(4_001, 16),
    parent: hexId(1, 16),
    name: 'orphan-b',
    at: 30_000,
    ms: 20
  });
  initial.push({
    trace: tid(40),
    span: hexId(4_002, 16),
    parent: hexId(1, 16),
    name: 'orphan-a',
    at: 29_000,
    ms: 20
  });
  // Boundary spans exactly at the window start and end.
  initial.push({ trace: tid(41), span: hexId(4_101, 16), name: 'at start', at: 0, ms: 1 });
  initial.push({
    trace: tid(42),
    span: hexId(4_201, 16),
    name: 'at end',
    at: 600_000,
    ms: 1,
    status: 2
  });
  initial.push({ trace: tid(43), span: hexId(4_301, 16), name: 'after end', at: 600_001, ms: 1 });
  // Colliding trace ids in another app must never leak.
  for (const index of [1, 2, 3, 40]) {
    initial.push({
      app: FX_OTHER,
      trace: tid(index),
      span: hexId(index * 100 + 77, 16),
      name: 'foreign',
      at: 500,
      ms: 9_999,
      status: 2,
      service: 'foreign'
    });
  }
  initial.push({
    app: FX_OTHER,
    trace: tid(99),
    span: hexId(9_900, 16),
    name: 'foreign only',
    at: 1_000,
    ms: 10
  });
  // Late spans (separate insert/part): extend duration, add errors, add services, add a root.
  late.push({
    trace: tid(4),
    span: hexId(9_401, 16),
    parent: hexId(400, 16),
    name: 'late child',
    at: 1_000 + 7_000 + 900,
    ms: 3_000,
    status: 2,
    service: 'late-worker'
  });
  late.push({
    trace: tid(10),
    span: hexId(9_101, 16),
    parent: hexId(1_000, 16),
    name: 'late child',
    at: 70_000,
    ms: 1,
    service: 'checkout'
  });
  late.push({
    trace: tid(40),
    span: hexId(9_400, 16),
    name: 'late root',
    at: 29_500,
    ms: 1_000,
    kind: 2
  });
  return { initial: initial.map(fixtureRow), late: late.map(fixtureRow) };
};

const seedFixture = async (client: ClickHouse) => {
  const { initial, late } = fixtureSpans();
  await client.insert({ table: 'traces_raw', format: 'JSONEachRow', values: initial });
  await client.insert({ table: 'traces_raw', format: 'JSONEachRow', values: late });
  return initial.length + late.length;
};

const benchInsert = (app: string, traces: number, startIso: string, days: number) => {
  const spacing = Math.floor((days * 86_400_000) / traces);
  const base = startIso.replace('T', ' ').replace('Z', '');
  return `
    INSERT INTO traces_raw (id, app_id, ingestion_key_id, received_at, expires_at, trace_id, span_id, parent_span_id, trace_state, name, kind, start_time, end_time, duration_ns, status_code, status_message, resource_attributes, scope_attributes, span_attributes, resource_schema_url, scope_name, scope_version, scope_schema_url, events_json, links_json, service_name, deployment_environment)
    SELECT
      concat('${app}-', toString(k), '-', toString(s)),
      '${app}',
      concat('key-', toString(k % 3)),
      start_at,
      toDateTime64('2036-01-01 00:00:00', 3),
      lower(hex(MD5(concat('${app}', toString(k))))),
      lower(substring(hex(MD5(concat('${app}', toString(k), '-', toString(s)))), 1, 16)),
      if(s = 0,
        multiIf(k % 50 = 7, 'ffffffffffffffff', k % 5 = 0, '0000000000000000', ''),
        lower(substring(hex(MD5(concat('${app}', toString(k), '-0'))), 1, 16))),
      '',
      multiIf(s = 0 AND k % 6 = 0, 'GET', s = 0, concat('GET /route-', toString(k % 40)), s % 2 = 1, 'SELECT orders', 'HTTP GET'),
      if(s = 0, if(k % 7 = 0, 5, 2), if(s % 2 = 1, 3, 1)),
      start_at,
      start_at + toIntervalMillisecond(dur_ms),
      dur_ms * 1000000,
      status,
      if(status = 2, 'timeout', ''),
      map('service.version', concat('1.', toString(k % 5)), 'deployment.environment.name', if(k % 3 = 2, 'canary', '')),
      map(),
      if(s = 0,
        map('http.route', concat('/route-', toString(k % 40)), 'http.request.method', 'GET', 'tier', if(k % 2 = 0, 'gold', 'free')),
        map('db.system', 'postgresql', 'server.address', concat('db-', toString(k % 4)))),
      '',
      concat('scope-', toString(k % 4)),
      '1.0',
      '',
      '[]',
      '[]',
      concat('svc-', toString((k + s) % 15)),
      multiIf(k % 3 = 0, 'production', k % 3 = 1, 'staging', '')
    FROM (
      SELECT
        k,
        s,
        toDateTime64('${base}', 3)
          + toIntervalMillisecond((toInt64(k) - if(k % 10 = 1, 1, 0)) * ${spacing}
          + if(s = 0, 0, if(k % 9 = 4 AND s = 1, -5, toInt64(s) * 3))) AS start_at,
        toInt64(if(s = 0, 20 + intDiv((k * 7919) % 3000, 10) * 10, 1 + (k * 31 + s * 17) % 400)) AS dur_ms,
        toUInt8(if(k % 23 = 0 AND s = k % 12, 2, if(s = 0, 1, 0))) AS status
      FROM (SELECT number AS k, arrayJoin(range(1 + number % 12)) AS s FROM numbers(${traces}))
    )`;
};

// Late spans arrive after the trace was first written (a separate part that is not merged).
const benchLateInsert = (app: string, traces: number, startIso: string, days: number) => {
  const spacing = Math.floor((days * 86_400_000) / traces);
  const base = startIso.replace('T', ' ').replace('Z', '');
  return `
    INSERT INTO traces_raw (id, app_id, ingestion_key_id, received_at, expires_at, trace_id, span_id, parent_span_id, name, kind, start_time, end_time, duration_ns, status_code, resource_attributes, span_attributes, scope_name, service_name, deployment_environment, events_json, links_json)
    SELECT
      concat('${app}-late-', toString(k)), '${app}', 'key-late', start_at, toDateTime64('2036-01-01 00:00:00', 3),
      lower(hex(MD5(concat('${app}', toString(k))))),
      lower(substring(hex(MD5(concat('${app}', toString(k), '-late'))), 1, 16)),
      lower(substring(hex(MD5(concat('${app}', toString(k), '-0'))), 1, 16)),
      'late callback', 1, start_at, start_at + toIntervalMillisecond(2500), toInt64(2500000000),
      toUInt8(if(k % 194 = 0, 2, 0)), map(), map(), 'scope-late', 'svc-late', 'production', '[]', '[]'
    FROM (
      SELECT number AS k,
        toDateTime64('${base}', 3) + toIntervalMillisecond((toInt64(k) - if(k % 10 = 1, 1, 0)) * ${spacing} + 700) AS start_at
      FROM numbers(${traces}) WHERE k % 97 = 0
    )`;
};

const seedBench = async (client: ClickHouse, traces: number) => {
  await client.command({ query: benchInsert(BENCH, traces, benchStart, 7) });
  await client.command({ query: benchInsert(NOISE, Math.floor(traces / 2), benchStart, 7) });
  await client.command({ query: 'OPTIMIZE TABLE traces_raw FINAL' });
  await client.command({ query: benchLateInsert(BENCH, traces, benchStart, 7) });
  await client.command({ query: 'SYSTEM STOP MERGES traces_raw' });
};

const listInput = (overrides: Record<string, unknown>) => ({
  limit: 4,
  time: fxTime,
  ...overrides
});

const fixtureScenarios = (): Scenario[] => {
  const list = (name: string, input: Record<string, unknown>, appId = FX): Scenario => ({
    name: `fx list ${name}`,
    appId,
    method: 'getTraces',
    input: listInput(input),
    walk: true
  });
  const sorts: Scenario[] = [];
  for (const sortBy of ['start_time', 'duration', 'span_count', 'trace_name']) {
    for (const sortOrder of ['desc', 'asc']) {
      sorts.push(list(`sort ${sortBy} ${sortOrder}`, { sortBy, sortOrder }));
    }
  }
  return [
    ...sorts,
    list('limit 1 duration desc', { limit: 1, sortBy: 'duration' }),
    list('limit 500', { limit: 500 }),
    list('services', { services: ['payments'] }),
    list('environments (resource fallback)', { environments: ['canary'] }),
    list('scopes', { scopes: ['scope-b'], sortBy: 'span_count' }),
    list('ingestion keys', { ingestionKeyIds: ['key-b'] }),
    list('status codes', { statusCodes: [2] }),
    list('statuses error', { statuses: ['error'], sortBy: 'duration', sortOrder: 'asc' }),
    list('statuses ok', { statuses: ['ok'] }),
    list('statuses both', { statuses: ['ok', 'error'] }),
    list('operations', { operations: ['op-1', 'GET'], sortBy: 'trace_name' }),
    list('trace ids', { traceIds: [tid(1), tid(4), tid(40), tid(99)] }),
    list('search', { search: 'SELECT' }),
    list('search trace id', { search: tid(12).slice(-6) }),
    list('min/max duration', {
      minDurationNs: 150_000_000,
      maxDurationNs: 900_000_000,
      sortBy: 'duration'
    }),
    list('condition duration gt', {
      conditions: [{ attribute: 'trace.duration', operator: 'gt', value: '400ms' }]
    }),
    list('condition span_count gte', {
      conditions: [{ attribute: 'trace.span_count', operator: 'gte', value: '3' }],
      sortBy: 'span_count',
      sortOrder: 'asc'
    }),
    list('condition name contains', {
      conditions: [{ attribute: 'trace.name', operator: 'contains', value: 'op-' }]
    }),
    list('condition status neq error', {
      conditions: [{ attribute: 'trace.status', operator: 'neq', value: 'error' }]
    }),
    list('condition trace id in', {
      conditions: [
        { attribute: 'trace.id', operator: 'in', value: `${tid(3)}|${tid(6)}|${tid(9)}` }
      ]
    }),
    list('condition span attr', {
      conditions: [{ attribute: 'span.db.system', operator: 'eq', value: 'postgresql' }]
    }),
    list('condition resource attr', {
      conditions: [{ attribute: 'resource.service.version', operator: 'eq', value: '1.2.3' }]
    }),
    list('condition dependency', {
      conditions: [{ attribute: 'dependency.name', operator: 'contains', value: 'db-1' }],
      sortBy: 'duration'
    }),
    list('condition status message', {
      conditions: [{ attribute: 'status.message', operator: 'eq', value: 'timeout' }]
    }),
    list('combined inner+outer', {
      services: ['checkout', 'postgres-client'],
      statuses: ['error'],
      conditions: [{ attribute: 'trace.span_count', operator: 'gt', value: '1' }],
      sortBy: 'span_count'
    }),
    list('empty result', { services: ['nobody'] }),
    list('outside window', { time: range('2026-11-19T11:00:00.000Z', '2026-11-19T12:00:00.000Z') }),
    list('boundary window', {
      time: range('2026-11-19T10:00:00.000Z', '2026-11-19T10:00:01.000Z'),
      sortBy: 'duration',
      sortOrder: 'asc'
    }),
    list('app isolation', {}, FX_OTHER),
    {
      name: 'fx list cursor missing trace',
      appId: FX,
      method: 'getTraces',
      input: listInput({ cursor: tid(777) })
    },
    {
      name: 'fx list cursor filtered-out trace (statuses error)',
      appId: FX,
      method: 'getTraces',
      input: listInput({ statuses: ['error'], cursor: tid(2), sortBy: 'duration' }),
      walk: true
    },
    {
      name: 'fx list cursor from other app',
      appId: FX,
      method: 'getTraces',
      input: listInput({ cursor: tid(99) }),
      walk: true
    },
    {
      name: 'fx list cursor trace outside time window',
      appId: FX,
      method: 'getTraces',
      input: listInput({ cursor: tid(43), sortOrder: 'asc' }),
      walk: true
    },
    {
      name: 'fx metrics 10 buckets',
      appId: FX,
      method: 'getTraceMetrics',
      input: { time: fxTime, bucketCount: 10 }
    },
    {
      name: 'fx metrics 60 buckets',
      appId: FX,
      method: 'getTraceMetrics',
      input: { time: fxTime }
    },
    {
      name: 'fx metrics 240 buckets',
      appId: FX,
      method: 'getTraceMetrics',
      input: { time: fxTime, bucketCount: 240 }
    },
    {
      name: 'fx metrics boundary window',
      appId: FX,
      method: 'getTraceMetrics',
      input: { time: range('2026-11-19T10:05:00.000Z', fxEnd), bucketCount: 13 }
    },
    {
      name: 'fx metrics empty',
      appId: FX,
      method: 'getTraceMetrics',
      input: { time: range('2026-11-20T10:00:00.000Z', '2026-11-20T11:00:00.000Z') }
    },
    {
      name: 'fx metrics app isolation',
      appId: FX_OTHER,
      method: 'getTraceMetrics',
      input: { time: fxTime, bucketCount: 10 }
    },
    {
      name: 'fx service summary',
      appId: FX,
      method: 'getTraceServiceSummary',
      input: { time: fxTime }
    },
    {
      name: 'fx service summary isolation',
      appId: FX_OTHER,
      method: 'getTraceServiceSummary',
      input: { time: fxTime }
    },
    { name: 'fx trace summary', appId: FX, method: 'getTraceSummary', input: { time: fxTime } },
    {
      name: 'fx trace summary filtered',
      appId: FX,
      method: 'getTraceSummary',
      input: { time: fxTime, services: ['checkout'], statusCodes: [0, 2] }
    },
    {
      name: 'fx traces trend',
      appId: FX,
      method: 'getTracesTrend',
      input: { time: range('2026-11-19T10:05:00.000Z', fxEnd) }
    },
    { name: 'fx total traces', appId: FX, method: 'getTotalTraces', input: { time: fxTime } }
  ];
};

const benchList = (
  name: string,
  time: ReturnType<typeof range>,
  input: Record<string, unknown> = {},
  page = 0
): Scenario => ({
  name: `bench list ${name}`,
  appId: BENCH,
  method: 'getTraces',
  input: { limit: 250, time, ...input },
  page
});

const benchScenarios = (): Scenario[] => [
  benchList('1h start desc p1', bench1h),
  benchList('24h start desc p1', bench24h),
  benchList('24h start desc p10', bench24h, {}, 9),
  benchList('7d start desc p1', bench7d),
  benchList('7d start desc p5', bench7d, {}, 4),
  benchList('24h start asc p1', bench24h, { sortOrder: 'asc' }),
  benchList('24h duration desc p1', bench24h, { sortBy: 'duration' }),
  benchList('24h duration desc p10', bench24h, { sortBy: 'duration' }, 9),
  benchList('24h span_count desc p1', bench24h, { sortBy: 'span_count' }),
  benchList('24h span_count asc p5', bench24h, { sortBy: 'span_count', sortOrder: 'asc' }, 4),
  benchList('24h trace_name asc p1', bench24h, { sortBy: 'trace_name', sortOrder: 'asc' }),
  benchList('24h service filter p1', bench24h, { services: ['svc-3'] }),
  benchList('24h status error p1', bench24h, { statuses: ['error'] }),
  benchList('24h status error p2', bench24h, { statuses: ['error'] }, 1),
  benchList('24h search p1', bench24h, { search: 'route-17' }),
  benchList('24h broad search p1', bench24h, { search: 'SELECT' }),
  benchList('24h resource attr condition p1', bench24h, {
    conditions: [{ attribute: 'resource.service.version', operator: 'eq', value: '1.2' }]
  }),
  benchList('24h duration condition p1', bench24h, {
    conditions: [{ attribute: 'trace.duration', operator: 'gt', value: '2s' }],
    sortBy: 'duration'
  }),
  { name: 'bench metrics 1h', appId: BENCH, method: 'getTraceMetrics', input: { time: bench1h } },
  { name: 'bench metrics 24h', appId: BENCH, method: 'getTraceMetrics', input: { time: bench24h } },
  { name: 'bench metrics 7d', appId: BENCH, method: 'getTraceMetrics', input: { time: bench7d } },
  {
    name: 'bench service summary 24h',
    appId: BENCH,
    method: 'getTraceServiceSummary',
    input: { time: bench24h }
  },
  {
    name: 'bench trace summary 24h',
    appId: BENCH,
    method: 'getTraceSummary',
    input: { time: bench24h }
  },
  {
    name: 'bench traces trend 24h',
    appId: BENCH,
    method: 'getTracesTrend',
    input: { time: bench24h }
  }
];

const throughputScenarios = [
  'bench list 24h start desc p1',
  'bench list 24h start desc p10',
  'bench list 24h duration desc p1',
  'bench metrics 24h'
];

const shiftTime = (input: Record<string, unknown>, offsetMs: number) => {
  if (!offsetMs) return input;
  const time = input.time as { start: string; end: string };
  const shift = (value: string) => new Date(Date.parse(value) + offsetMs).toISOString();
  return { ...input, time: { ...time, start: shift(time.start), end: shift(time.end) } };
};

// Only output aspects the unchanged service already leaves unspecified are normalized:
// groupUniqArray() set order, ORDER BY total DESC ties in the service summary, and
// quantile(0.95) values over more than ClickHouse's 8192-sample reservoir, which vary
// between identical baseline runs. Only a p95 whose own population (`total`) exceeds the
// reservoir is masked; sampled values are kept in <label>.sampled.json. Smaller bench
// buckets and every fixture p95 are compared exactly.
const canonicalize = (scenario: Scenario, value: unknown, sampled: Record<string, unknown>) => {
  const result = structuredClone(value) as unknown;
  const pages = (Array.isArray(result) ? result : [result]) as {
    data?: Record<string, unknown> & {
      traces?: { service_names: string[]; deployment_environments: string[] }[];
      services?: { name: string; total: number; p95LatencyMs?: unknown }[];
    };
  }[];
  for (const page of pages) {
    for (const trace of page.data?.traces ?? []) {
      trace.service_names = [...trace.service_names].sort();
      trace.deployment_environments = [...trace.deployment_environments].sort();
    }
    page.data?.services?.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }
  if (scenario.appId === BENCH && scenario.method !== 'getTraces') {
    const values: unknown[] = [];
    const mask = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      for (const [key, child] of Object.entries(node)) {
        if (key === 'p95LatencyMs' && !(Number((node as { total?: unknown }).total) <= 8192)) {
          values.push(child);
          (node as Record<string, unknown>)[key] = 'sampled';
        } else mask(child);
      }
    };
    mask(result);
    sampled[scenario.name] = values;
  }
  return result;
};

const runTracesSuite = async (options: TracesOptions) => {
  const outDir = options.outDir ?? suiteRunsDir('traces');
  const label = validateLabel(options.label, '--label');
  const compare = options.compare ? validateLabel(options.compare, '--compare') : undefined;
  if (compare && label === compare) {
    throw new Error(`Refusing self-comparison: --label '${label}' matches --compare '${compare}'.`);
  }
  assertWritableLabel(outDir, label, options.overwrite);
  if (compare) assertBaselineOutputsExist(outDir, compare, '--compare');

  const profile = options.profile;
  const benchTraces = profileTraces[profile];
  const isSmoke = profile === 'smoke';
  const warmup = options.warmup ?? (isSmoke ? 1 : 3);
  const samples = options.samples ?? (isSmoke ? 5 : 15);
  const coldSamples = options.coldSamples ?? (isSmoke ? 1 : 3);
  const concurrency = options.concurrency ?? (isSmoke ? 4 : 8);
  const concurrencyRounds = options.concurrencyRounds ?? (isSmoke ? 1 : 3);
  const fixedWarm = options.fixedWarm ?? false;
  const noConditionCache = options.noConditionCache ?? true;

  const correctness = [...fixtureScenarios(), ...(benchTraces ? benchScenarios() : [])];
  const perf = benchTraces
    ? benchScenarios().filter((scenario) => !options.only || scenario.name.includes(options.only))
    : [];
  if (options.only && benchTraces && !perf.length) {
    throw new Error(`--only '${options.only}' matched no perf scenarios.`);
  }

  return withDisposableClickHouse(
    { image: options.image, noConditionCache },
    async ({ client, tagged, version, image }) => {
      const seedStart = performance.now();
      const fixtureRows = await seedFixture(client);
      if (benchTraces) await seedBench(client, benchTraces);
      const storage = await (
        await client.query({
          format: 'JSONEachRow',
          query: `SELECT app_id, count() AS spans, uniqExact(trace_id) AS traces FROM traces_raw GROUP BY app_id ORDER BY app_id`
        })
      ).json();
      const parts = await (
        await client.query({
          format: 'JSONEachRow',
          query: `SELECT count() AS parts, sum(rows) AS rows, formatReadableSize(sum(data_compressed_bytes)) AS compressed FROM system.parts WHERE table = 'traces_raw' AND active`
        })
      ).json();
      console.log(
        `[traces] ClickHouse ${version} seeded ${fixtureRows} fixture spans + ${benchTraces} bench traces in ${((performance.now() - seedStart) / 1000).toFixed(1)}s`
      );

      const service = new TracesService(tagged, createBenchmarkLogger(options.verbose));
      const call = (method: Method, input: Record<string, unknown>, appId: string) =>
        (service[method] as (input: unknown, context: { appId: string }) => Promise<unknown>).call(
          service,
          input,
          { appId }
        );

      // Pages are followed with the returned cursor; each page response is recorded verbatim.
      const runCorrectness = async (scenario: Scenario, tag: string) => {
        if (scenario.method !== 'getTraces' || (!scenario.walk && !scenario.page)) {
          return {
            result: await call(scenario.method, scenario.input, scenario.appId),
            cursor: undefined
          };
        }
        const pages: unknown[] = [];
        let cursor = scenario.input.cursor as string | undefined;
        let pageCursor: string | undefined;
        for (let page = 0; page < 1_000; page++) {
          if (scenario.page !== undefined && page === scenario.page) pageCursor = cursor;
          const response = (
            await traceRequest(`${tag}|${page}`, () =>
              call('getTraces', { ...scenario.input, cursor }, scenario.appId)
            )
          ).value as { success: boolean; data?: { nextCursor: string | null } };
          pages.push(response);
          if (!response.success || !response.data?.nextCursor) break;
          if (scenario.page !== undefined && page >= scenario.page) break;
          if (!scenario.walk && scenario.page === undefined) break;
          cursor = response.data.nextCursor;
        }
        return { result: pages, cursor: pageCursor };
      };

      const outputs: Record<string, unknown> = {};
      const cursors: Record<string, string | undefined> = {};
      const unstable: string[] = [];
      const unstableRepeats: Record<string, unknown> = {};
      const sampled: Record<string, unknown> = {};
      for (const scenario of correctness) {
        const first = await runCorrectness(scenario, `${label}|check|${scenario.name}`);
        const again = await runCorrectness(scenario, `${label}|check|${scenario.name}`);
        const firstResult = canonicalize(scenario, first.result, sampled);
        const againResult = canonicalize(scenario, again.result, {});
        if (JSON.stringify(firstResult) !== JSON.stringify(againResult)) {
          unstable.push(scenario.name);
          unstableRepeats[scenario.name] = againResult;
        }
        outputs[scenario.name] = firstResult;
        cursors[scenario.name] = first.cursor;
      }

      let mismatched: string[] = [];
      let missing: string[] = [];
      let extra: string[] = [];
      await writeJson(resolve(outDir, `${label}.outputs.json`), outputs, true);
      if (unstable.length) {
        await writeJson(resolve(outDir, `${label}.unstable-repeats.json`), unstableRepeats, true);
      }
      if (Object.keys(sampled).length) {
        await writeJson(resolve(outDir, `${label}.sampled.json`), sampled, true);
      }
      if (compare) {
        const baseline = await readJson<Record<string, unknown>>(
          resolve(outDir, `${compare}.outputs.json`)
        );
        const comparison = compareExactOutputs(baseline, outputs);
        ({ mismatched, missing, extra } = comparison);
        await writeJson(resolve(outDir, `${label}.output-comparison.json`), {
          against: compare,
          scenarios: comparison.scenarios,
          mismatched,
          missing,
          extra,
          unstable
        });
      }
      console.log(
        `[traces] correctness: ${correctness.length} scenarios, unstable ${unstable.length}, mismatched ${mismatched.length}, missing ${missing.length}, extra ${extra.length}`
      );
      if (unstable.length) console.log(`[traces] unstable: ${unstable.join(', ')}`);
      if (mismatched.length) console.log(`[traces] mismatched: ${mismatched.join(', ')}`);

      const execute = async (scenario: Scenario, input: Record<string, unknown>, tag: string) => {
        const startedAt = performance.now();
        const { value, calls } = await traceRequest(tag, () =>
          call(scenario.method, input, scenario.appId).catch(() => ({ success: false }))
        );
        return {
          ms: performance.now() - startedAt,
          queries: calls,
          failed: !(value as { success?: boolean }).success
        };
      };

      const results: Record<string, Record<string, unknown>> = {};
      let performanceFailures = 0;
      for (const scenario of perf) {
        const base = scenario.page
          ? { ...scenario.input, cursor: cursors[scenario.name] }
          : scenario.input;
        if (scenario.page && !base.cursor) throw new Error(`No cursor for ${scenario.name}`);
        const coldTimes: number[] = [];
        const warmTimes: number[] = [];
        let queries = 0;
        for (let index = 0; index < coldSamples; index++) {
          await dropClickHouseCaches(client);
          const sample = await execute(scenario, base, `${label}|cold|${scenario.name}|${index}`);
          coldTimes.push(sample.ms);
          if (sample.failed) performanceFailures++;
          queries = sample.queries;
        }
        const offset = (index: number) => (fixedWarm ? 0 : index * 1_013);
        for (let index = 0; index < warmup; index++) {
          await execute(
            scenario,
            shiftTime(base, -offset(index + 1)),
            `${label}|warmup|${scenario.name}`
          );
        }
        for (let index = 0; index < samples; index++) {
          const sample = await execute(
            scenario,
            shiftTime(base, offset(index + 1)),
            `${label}|warm|${scenario.name}|${index}`
          );
          warmTimes.push(sample.ms);
          queries = sample.queries;
          if (sample.failed) performanceFailures++;
        }
        let throughput: unknown = null;
        if (concurrency > 1 && throughputScenarios.includes(scenario.name)) {
          const latencies: number[] = [];
          let failures = 0;
          const startedAt = performance.now();
          for (let round = 0; round < concurrencyRounds; round++) {
            const batch = await Promise.all(
              Array.from({ length: concurrency }, (_, index) =>
                execute(
                  scenario,
                  shiftTime(base, 50_000 + (round * concurrency + index) * 1_013),
                  `${label}|conc|${scenario.name}|${round}-${index}`
                )
              )
            );
            latencies.push(...batch.map((sample) => sample.ms));
            failures += batch.filter((sample) => sample.failed).length;
          }
          performanceFailures += failures;
          const seconds = (performance.now() - startedAt) / 1000;
          throughput = {
            concurrency,
            requests: latencies.length,
            failures,
            successfulRequestsPerSecond: +((latencies.length - failures) / seconds).toFixed(2),
            latency: stats(latencies)
          };
        }
        results[scenario.name] = {
          appId: scenario.appId,
          method: scenario.method,
          queries,
          warm: stats(warmTimes),
          cold: stats(coldTimes),
          throughput
        };
        console.log(
          `[traces] ${scenario.name}: warm median ${stats(warmTimes)?.median}ms, cold median ${stats(coldTimes)?.median ?? '-'}ms`
        );
      }

      if (perf.length) {
        await client.command({ query: 'SYSTEM FLUSH LOGS' });
        const log = await (
          await client.query({
            format: 'JSONEachRow',
            query: `SELECT splitByChar('|', log_comment)[2] AS mode, splitByChar('|', log_comment)[3] AS scenario, log_comment, count() AS queries, sum(read_rows) AS read_rows, sum(read_bytes) AS read_bytes, max(memory_usage) AS max_query_memory, sum(query_duration_ms) AS server_ms, sum(ProfileEvents['UserTimeMicroseconds'] + ProfileEvents['SystemTimeMicroseconds']) AS cpu_us
              FROM system.query_log WHERE type = 'QueryFinish' AND startsWith(log_comment, '${label}|') AND splitByChar('|', log_comment)[2] IN ('cold', 'warm', 'conc') GROUP BY log_comment`
          })
        ).json<Record<string, string>>();
        for (const [name, entry] of Object.entries(results)) {
          for (const mode of ['warm', 'cold', 'conc']) {
            const rows = log.filter((row) => row.scenario === name && row.mode === mode);
            if (!rows.length) continue;
            const median = (key: string) =>
              rows.map((row) => Number(row[key])).sort((a, b) => a - b)[
                Math.floor(rows.length / 2)
              ];
            entry[`${mode}Server`] = {
              requests: rows.length,
              readRows: median('read_rows'),
              readBytes: median('read_bytes'),
              maxQueryMemory: median('max_query_memory'),
              serverMs: median('server_ms'),
              cpuMs: median('cpu_us') / 1000
            };
          }
        }
        const errors = await (
          await client.query({
            format: 'JSONEachRow',
            query: `SELECT log_comment, exception FROM system.query_log WHERE type NOT IN ('QueryStart', 'QueryFinish') AND startsWith(log_comment, '${label}|') LIMIT 5`
          })
        ).json();
        if (errors.length) console.error('[traces] query errors', errors);
      }

      const summaryPath = resolve(outDir, `${label}.json`);
      await writeJson(summaryPath, {
        suite: 'traces',
        label,
        profile,
        provenance: collectProvenance({ clickhouseImage: image, clickhouseVersion: version }),
        clickhouse: version,
        node: process.version,
        warmup,
        samples,
        coldSamples,
        movingWarmWindows: !fixedWarm,
        concurrency,
        concurrencyRounds,
        conditionCacheDisabled: noConditionCache,
        benchTraces,
        storage,
        parts,
        correctnessScenarios: correctness.length,
        performanceFailures,
        unstable,
        mismatched,
        missing,
        extra,
        perf: results
      });
      const ok =
        unstable.length === 0 &&
        mismatched.length === 0 &&
        missing.length === 0 &&
        extra.length === 0 &&
        performanceFailures === 0;
      console.log(`[traces] wrote ${summaryPath} (ok=${ok}, failures=${performanceFailures})`);
      return { ok, summaryPath };
    }
  );
};

export { runTracesSuite, type TracesOptions, type TracesProfile };
