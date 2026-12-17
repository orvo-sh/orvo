import { MemoryCache } from "@repo/cache";
import { createGetCachedPanelData } from "$lib/server/services/dashboard/methods/get-cached-panel-data";
import { getDb, getDbClient, type DB } from "@repo/db";
import { incident, heartbeatMonitor } from "@repo/db/schema";
import {
  startPostgresContainer,
  applyPostgresMigrations,
  stopPostgresContainer,
} from "../../helpers/postgres";
import { createOrganization, createApp } from "../../helpers/app-fixtures";
import {
  dashboardTemplates,
  createDashboardFromTemplate,
} from "$lib/dashboards/templates";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  startClickHouseContainer,
  getClickHouseTestClient,
  applyClickHouseMigrations,
  stopClickHouseContainer,
} from "../../helpers/clickhouse";
import { createTestLogger } from "../../helpers/logger";
import { createGetPanelData } from "$lib/server/services/dashboard/methods/get-panel-data";
import type { DashboardPanel } from "$lib/dashboards/schema";

describe("dashboard panel queries", () => {
  let postgres: Awaited<ReturnType<typeof startPostgresContainer>>;
  let db: DB;
  let container: Awaited<ReturnType<typeof startClickHouseContainer>>;
  let clickhouse: ReturnType<typeof getClickHouseTestClient>;
  const panel: DashboardPanel = {
    id: "test",
    title: "Test",
    visualization: "time_series",
    x: 0,
    y: 0,
    w: 12,
    h: 6,
    source: "traces",
    measure: "count",
    aggregation: "avg",
    metricName: "",
    service: "",
    environment: "",
    groupBy: "none",
    unit: "auto",
    text: "",
  };
  beforeAll(async () => {
    [container, postgres] = await Promise.all([
      startClickHouseContainer(),
      startPostgresContainer(),
    ]);
    db = getDb(postgres.getConnectionUri());
    await applyPostgresMigrations(db);
    const organization = await createOrganization(db);
    await createApp(db, { organizationId: organization.id, id: "app_a" });
    await createApp(db, { organizationId: organization.id, id: "app_b" });
    clickhouse = getClickHouseTestClient(container);
    await applyClickHouseMigrations(clickhouse);
    await clickhouse.command({
      query: `INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, start_time, end_time, duration_ns, service_name, deployment_environment, status_code) SELECT toString(number), if(number < 4, 'app_a', 'app_b'), now64(3), now64(3) + INTERVAL 7 DAY, toString(number), toString(number), 'GET /', now64(3) - INTERVAL 10 MINUTE, now64(3) - INTERVAL 10 MINUTE, (number + 1) * 1000000, if(number % 2 = 0, 'api', 'worker'), 'production', if(number = 0, 2, 1) FROM numbers(6)`,
    });
    await clickhouse.command({
      query: `INSERT INTO logs_raw (id, app_id, received_at, expires_at, timestamp, observed_timestamp, body, severity_number, severity_text, service_name, deployment_environment) SELECT toString(number), if(number < 4, 'app_a', 'app_b'), now64(3), now64(3) + INTERVAL 7 DAY, now64(3) - INTERVAL 10 MINUTE, now64(3), 'Message', if(number = 0, 17, 9), if(number = 0, 'ERROR', 'INFO'), 'api', 'production' FROM numbers(6)`,
    });
    await clickhouse.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, metric_name, metric_type, value_double, service_name, deployment_environment, host_name) SELECT toString(number), if(number < 4, 'app_a', 'app_b'), now64(3), now64(3) + INTERVAL 7 DAY, now64(3) - INTERVAL 10 MINUTE, 'test.gauge', 'gauge', (number + 1) * 10, 'api', 'production', if(number % 2 = 0, 'host-a', 'host-b') FROM numbers(6)`,
    });
  });
  afterAll(async () => {
    if (container) await stopClickHouseContainer(container, clickhouse);
    if (postgres) {
      await getDbClient(postgres.getConnectionUri()).end();
      await stopPostgresContainer(postgres);
    }
  });
  const query = (patch: Partial<DashboardPanel> = {}, appId = "app_a") =>
    createGetPanelData({ db, clickhouse, logger: createTestLogger() as never })(
      { panel: { ...panel, ...patch }, timeRange: "last_hour" },
      { appId },
    );

  test("real telemetry queries share cached work, isolate apps, and honor forced refresh", async () => {
    let queries = 0;
    const load = createGetPanelData({
      db,
      logger: createTestLogger() as never,
      clickhouse: {
        query: (params: Parameters<typeof clickhouse.query>[0]) => {
          queries++;
          return clickhouse.query(params);
        },
      } as never,
    });
    const get = createGetCachedPanelData({
      getPanelData: load,
      cache: new MemoryCache<Awaited<ReturnType<typeof load>>>({
        ttlMs: 10_000,
        maxEntries: 10,
      }),
      run: (load) => load(),
      logger: createTestLogger() as never,
    });
    const input = {
      panel: { ...panel, visualization: "stat" as const },
      timeRange: "last_hour" as const,
      endAt: new Date().toISOString(),
    };
    const [first, copy] = await Promise.all([
      get(input, { appId: "app_a" }),
      get(
        { ...input, panel: { ...input.panel, id: "copy", title: "Copy" } },
        { appId: "app_a" },
      ),
    ]);
    expect(first).toEqual(copy);
    expect(first).toMatchObject({
      success: true,
      data: { series: [{ value: 4, previousValue: 0 }] },
    });
    expect(queries).toBe(2);
    await get({ ...input, fresh: true }, { appId: "app_a" });
    expect(queries).toBe(4);
    expect(await get(input, { appId: "app_b" })).toMatchObject({
      success: true,
      data: { series: [{ value: 2 }] },
    });
    expect(queries).toBe(6);
  });
  test("reports the full total and group coverage beyond the top eight", async () => {
    await clickhouse.command({
      query: `INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, start_time, end_time, duration_ns, service_name) SELECT toString(number), 'app_coverage', now64(3), now64(3) + INTERVAL 7 DAY, toString(number), toString(number), 'GET /', now64(3), now64(3), 1000000, concat('service-', toString(number)) FROM numbers(12)`,
    });
    for (const visualization of ["donut", "time_series"] as const) {
      const result = await query(
        { visualization, groupBy: "service" },
        "app_coverage",
      );
      expect(result).toMatchObject({
        success: true,
        data: { total: 12, seriesCount: 12 },
      });
      if (result.success) expect(result.data.series).toHaveLength(8);
    }
    expect(
      await query({ visualization: "donut", measure: "error_rate" }),
    ).toMatchObject({ success: false });
  });
  test("compares stat panels with an equal preceding time window", async () => {
    await clickhouse.command({
      query: `INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, start_time, end_time, duration_ns, service_name) SELECT toString(number), 'app_comparison', now64(3), now64(3) + INTERVAL 7 DAY, toString(number), toString(number), 'GET /', now64(3) - if(number < 2, INTERVAL 10 MINUTE, INTERVAL 70 MINUTE), now64(3), if(number < 2, 2000000000, 1000000000), 'api' FROM numbers(6)`,
    });
    expect(
      await query({ visualization: "stat" }, "app_comparison"),
    ).toMatchObject({
      success: true,
      data: {
        series: [expect.objectContaining({ value: 2, previousValue: 4 })],
      },
    });
    expect(
      await query(
        { visualization: "stat", measure: "duration", unit: "s" },
        "app_comparison",
      ),
    ).toMatchObject({
      success: true,
      data: {
        series: [expect.objectContaining({ value: 2, previousValue: 1 })],
      },
    });
  });
  test("returns grouped donut values and gauge percentages through the panel query", async () => {
    expect(
      await query({ visualization: "donut", groupBy: "service" }),
    ).toMatchObject({
      success: true,
      data: {
        series: [
          expect.objectContaining({ name: "api", value: 2 }),
          expect.objectContaining({ name: "worker", value: 2 }),
        ],
      },
    });
    expect(
      await query({
        visualization: "gauge",
        measure: "error_rate",
        gaugeMin: 0,
        gaugeMax: 100,
      }),
    ).toMatchObject({
      success: true,
      data: { unit: "%", series: [expect.objectContaining({ value: 25 })] },
    });
  });
  test("HTTP panels count server requests once and group by route and status, including 5xx failures", async () => {
    await clickhouse.command({
      query: `INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, kind, start_time, end_time, duration_ns, status_code, span_attributes)
      SELECT concat('http_', toString(number)), 'app_api', now64(3), now64(3) + INTERVAL 7 DAY, 'trace', toString(number), 'request', if(number = 2, 3, 2), now64(3) - INTERVAL 5 MINUTE, now64(3), (number + 1) * 10000000, 0,
      map('http.request.method', 'GET', 'http.route', if(number = 0, '/orders', '/checkout'), 'http.response.status_code', if(number = 1, '503', '200')) FROM numbers(3)`,
    });
    expect(await query({ traceScope: "server" }, "app_api")).toMatchObject({
      data: { series: [expect.objectContaining({ value: 2 })] },
    });
    expect(
      await query({ traceScope: "server", measure: "success_rate" }, "app_api"),
    ).toMatchObject({
      data: { unit: "%", series: [expect.objectContaining({ value: 50 })] },
    });
    expect(
      await query(
        {
          traceScope: "server",
          measure: "error_rate",
          groupBy: "endpoint",
          visualization: "table",
        },
        "app_api",
      ),
    ).toMatchObject({
      data: {
        series: [
          expect.objectContaining({ name: "GET /checkout", value: 100 }),
          expect.objectContaining({ name: "GET /orders", value: 0 }),
        ],
      },
    });
    expect(
      await query({ traceScope: "server", groupBy: "http_status" }, "app_api"),
    ).toMatchObject({
      data: {
        series: [
          expect.objectContaining({ name: "200", value: 1 }),
          expect.objectContaining({ name: "503", value: 1 }),
        ],
      },
    });
  });

  test("AI panels exclude unrelated spans and derive token totals, ratios, latency and failures from model calls", async () => {
    await clickhouse.command({
      query: `INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, start_time, end_time, duration_ns, status_code, span_attributes)
      SELECT concat('ai_', toString(number)), 'app_ai', now64(3), now64(3) + INTERVAL 7 DAY, 'trace', toString(number), 'call', now64(3) - INTERVAL 5 MINUTE, now64(3), (number + 1) * 10000000, if(number = 1, 2, 0),
      if(number = 2, map('http.route', '/'), map('gen_ai.request.model', 'model-a', 'gen_ai.provider.name', 'provider-a', 'gen_ai.usage.input_tokens', '100', 'gen_ai.usage.output_tokens', '20')) FROM numbers(3)`,
    });
    expect(await query({ traceScope: "ai" }, "app_ai")).toMatchObject({
      data: { series: [expect.objectContaining({ value: 2 })] },
    });
    expect(
      await query({ traceScope: "ai", measure: "total_tokens" }, "app_ai"),
    ).toMatchObject({
      data: {
        unit: "tokens",
        series: [expect.objectContaining({ value: 240 })],
      },
    });
    expect(
      await query(
        { traceScope: "ai", measure: "input_output_ratio", groupBy: "model" },
        "app_ai",
      ),
    ).toMatchObject({
      data: {
        series: [expect.objectContaining({ name: "model-a", value: 5 })],
      },
    });
    expect(
      await query(
        { traceScope: "ai", measure: "error_rate", groupBy: "provider" },
        "app_ai",
      ),
    ).toMatchObject({
      data: {
        series: [expect.objectContaining({ name: "provider-a", value: 50 })],
      },
    });
    expect(
      await query(
        {
          traceScope: "ai",
          measure: "duration",
          aggregation: "avg",
          groupBy: "model",
        },
        "app_ai",
      ),
    ).toMatchObject({
      data: {
        series: [expect.objectContaining({ name: "model-a", value: 15 })],
      },
    });
    expect(
      await query(
        { traceScope: "ai", model: "absent", measure: "total_tokens" },
        "app_ai",
      ),
    ).toMatchObject({ data: { series: [] } });
  });

  test("infrastructure panels use idle/used states and combine counter rates per interface with reset handling", async () => {
    await clickhouse.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, metric_name, metric_type, value_double, host_name, attributes)
      SELECT concat('host_', toString(number)), 'app_infra', now64(3), now64(3) + INTERVAL 7 DAY, now64(3) - INTERVAL 10 MINUTE,
      ['system.cpu.utilization', 'system.cpu.utilization', 'system.memory.utilization', 'system.memory.utilization', 'system.filesystem.utilization'][number + 1], 'gauge', [0.8,0.2,0.6,0.4,0.75][number + 1], 'host-a', map('state', ['idle','user','used','free',''][number + 1]) FROM numbers(5)`,
    });
    const cpu = await query(
      {
        source: "metrics",
        measure: "value",
        metricName: "system.cpu.utilization",
        metricState: "idle",
        metricTransform: "cpu_busy",
        groupBy: "host",
      },
      "app_infra",
    );
    expect(cpu.success).toBe(true);
    if (cpu.success) expect(cpu.data.series[0].value).toBeCloseTo(20);
    expect(
      await query(
        {
          source: "metrics",
          measure: "value",
          metricName: "system.memory.utilization",
          metricState: "used",
          metricTransform: "percent",
          groupBy: "host",
        },
        "app_infra",
      ),
    ).toMatchObject({
      data: { unit: "%", series: [expect.objectContaining({ value: 60 })] },
    });
    await clickhouse.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, metric_name, metric_type, value_double, host_name, is_monotonic, attributes)
      SELECT concat('network_', toString(number)), 'app_infra', now64(3), now64(3) + INTERVAL 7 DAY, now64(3) - toIntervalMinute(10 - number % 3), 'system.network.io', 'sum', [100,160,30,1000,1120,1240][number + 1], 'host-a', true, map('device', if(number < 3, 'eth0', 'eth1')) FROM numbers(6)`,
    });
    expect(
      await query(
        {
          source: "metrics",
          measure: "value",
          metricName: "system.network.io",
          aggregation: "rate_per_sec",
          groupBy: "host",
          unit: "bytes/s",
        },
        "app_infra",
      ),
    ).toMatchObject({
      success: true,
      data: {
        series: [expect.objectContaining({ name: "host-a", value: 2.75 })],
      },
    });
    expect(
      await query(
        { source: "metrics", measure: "value", metricName: "missing.metric" },
        "app_infra",
      ),
    ).toMatchObject({ data: { series: [] } });
  });

  test("reliability counts incident openings in range and reports current heartbeat status without treating paused monitors as missed", async () => {
    await db.insert(incident).values([
      {
        id: "new_incident",
        appId: "app_a",
        sourceType: "heartbeat",
        sourceId: "monitor",
        sourceKey: "a",
        type: "heartbeat_missed",
        title: "Missed",
        severity: "critical",
      },
      {
        id: "old_incident",
        appId: "app_a",
        sourceType: "heartbeat",
        sourceId: "monitor",
        sourceKey: "b",
        type: "heartbeat_missed",
        title: "Old",
        severity: "critical",
        openedAt: new Date(Date.now() - 2 * 3600000),
      },
      {
        id: "other_incident",
        appId: "app_b",
        sourceType: "heartbeat",
        sourceId: "monitor",
        sourceKey: "c",
        type: "heartbeat_missed",
        title: "Other",
        severity: "critical",
      },
    ]);
    await db.insert(heartbeatMonitor).values([
      {
        id: "missed",
        appId: "app_a",
        name: "Missed",
        token: "a",
        expectedEverySeconds: 60,
        graceSeconds: 10,
        status: "missed",
      },
      {
        id: "paused",
        appId: "app_a",
        name: "Paused",
        token: "b",
        expectedEverySeconds: 60,
        graceSeconds: 10,
        status: "missed",
        pausedAt: new Date(),
      },
      {
        id: "healthy",
        appId: "app_a",
        name: "Healthy",
        token: "c",
        expectedEverySeconds: 60,
        graceSeconds: 10,
        status: "healthy",
      },
      {
        id: "other",
        appId: "app_b",
        name: "Other",
        token: "d",
        expectedEverySeconds: 60,
        graceSeconds: 10,
        status: "missed",
      },
    ]);
    expect(await query({ source: "incidents" })).toMatchObject({
      success: true,
      data: { series: [expect.objectContaining({ value: 1 })] },
    });
    expect(
      await query({
        source: "heartbeats",
        visualization: "stat",
        status: "missed",
      }),
    ).toMatchObject({
      success: true,
      data: { series: [expect.objectContaining({ value: 1, buckets: [] })] },
    });
    const snapshot = await query({
      source: "heartbeats",
      visualization: "table",
      groupBy: "status",
    });
    expect(snapshot).toMatchObject({
      success: true,
      data: {
        series: expect.arrayContaining([
          expect.objectContaining({ name: "Paused", value: 1 }),
          expect.objectContaining({ name: "Healthy", value: 1 }),
          expect.objectContaining({ name: "Missed", value: 1 }),
        ]),
      },
    });
  });

  test("counter rates honor delta temporality and sparse AI usage remains unavailable", async () => {
    await clickhouse.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, start_time, time, metric_name, metric_type, value_double, host_name, is_monotonic, aggregation_temporality)
      SELECT concat('delta_', toString(number)), 'app_delta', now64(3), now64(3) + INTERVAL 7 DAY, now64(3) - toIntervalMinute(11 - number), now64(3) - toIntervalMinute(10 - number), 'delta.io', 'sum', if(number < 2, 600, 99999), if(number < 2, 'host-delta', 'invalid-gauge'), number < 2, 'delta' FROM numbers(3)`,
    });
    expect(
      await query(
        {
          source: "metrics",
          measure: "value",
          metricName: "delta.io",
          aggregation: "rate_per_sec",
          groupBy: "host",
        },
        "app_delta",
      ),
    ).toMatchObject({
      success: true,
      data: {
        series: [expect.objectContaining({ name: "host-delta", value: 10 })],
      },
    });
    await clickhouse.command({
      query: `INSERT INTO traces_raw (id, app_id, received_at, expires_at, trace_id, span_id, name, start_time, end_time, span_attributes)
      SELECT concat('sparse_', toString(number)), 'app_sparse_ai', now64(3), now64(3) + INTERVAL 7 DAY, 'trace', toString(number), 'call', now64(3) - INTERVAL 5 MINUTE, now64(3),
      if(number = 0, map('gen_ai.request.model', 'zero-output', 'gen_ai.usage.input_tokens', '100', 'gen_ai.usage.output_tokens', '0'), map('gen_ai.request.model', 'missing-usage')) FROM numbers(2)`,
    });
    expect(
      await query(
        { traceScope: "ai", measure: "input_output_ratio", groupBy: "model" },
        "app_sparse_ai",
      ),
    ).toMatchObject({
      success: true,
      data: {
        series: [expect.objectContaining({ name: "zero-output", value: null })],
      },
    });
    expect(
      await query(
        { traceScope: "ai", measure: "total_tokens", model: "missing-usage" },
        "app_sparse_ai",
      ),
    ).toMatchObject({ success: true, data: { series: [] } });
  });

  test("counter rate buckets with no increase report zero, not missing data", async () => {
    await clickhouse.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, metric_name, metric_type, metric_unit, value_double, host_name, is_monotonic, aggregation_temporality, attributes)
      VALUES
        ('zr_0', 'app_zero_rate', now64(3), now64(3) + INTERVAL 7 DAY, now64(3) - INTERVAL 10 MINUTE, 'zero.net', 'sum', 'By', 100, 'host-z', true, 'cumulative', map('device', 'eth0')),
        ('zr_1', 'app_zero_rate', now64(3), now64(3) + INTERVAL 7 DAY, now64(3) - INTERVAL 9 MINUTE, 'zero.net', 'sum', 'By', 100, 'host-z', true, 'cumulative', map('device', 'eth0'))`,
    });
    const result = await query(
      {
        source: "metrics",
        measure: "value",
        metricName: "zero.net",
        aggregation: "rate_per_sec",
        groupBy: "host",
      },
      "app_zero_rate",
    );
    expect(result).toMatchObject({
      success: true,
      data: { series: [{ name: "host-z", value: 0 }] },
    });
    if (result.success) {
      const values = result.data.series[0]?.buckets.map(
        (bucket) => bucket.value,
      );
      expect(values?.filter((value) => value === 0)).toHaveLength(1);
      expect(values?.filter((value) => value === null)).toHaveLength(59);
    }
  });
  test("rejects conflicting metric units even outside the top eight series", async () => {
    await clickhouse.command({
      query: `INSERT INTO metrics_raw (id, app_id, received_at, expires_at, time, metric_name, metric_type, metric_unit, value_double, host_name)
      SELECT concat('cu_', toString(number)), 'app_conflict_tail', now64(3), now64(3) + INTERVAL 7 DAY, now64(3) - INTERVAL 5 MINUTE,
      'tail.conflict', 'gauge', if(number = 9, 's', 'ms'), toFloat64(100 - number * 10), concat('host-', toString(number)) FROM numbers(10)`,
    });
    for (const visualization of ["time_series", "table"] as const)
      expect(
        await query(
          {
            visualization,
            source: "metrics",
            measure: "value",
            metricName: "tail.conflict",
            aggregation: "avg",
            groupBy: "host",
          },
          "app_conflict_tail",
        ),
      ).toMatchObject({
        success: false,
        error:
          "This metric has conflicting units. Choose a metric with one consistent unit.",
      });
  });

  test("all launch template panels execute against the real query engines without manual configuration", async () => {
    for (const template of dashboardTemplates) {
      for (const configured of createDashboardFromTemplate(template).panels) {
        const result = await query(configured);
        expect(result.success, `${template.name}: ${configured.title}`).toBe(
          true,
        );
      }
    }
  });
});
