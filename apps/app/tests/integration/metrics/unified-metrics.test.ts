import { getClickHouseClient } from "@repo/clickhouse";
import { MetricsService } from "$lib/server/services/metrics";
import { queryMetric } from "$lib/server/services/metrics/metric-query";
import {
  getDefaultMetricAggregation,
  derivedMetrics,
} from "$lib/metric-definitions";
import { beforeAll, afterAll, test, expect } from "vitest";
import { createTestLogger } from "../../helpers/logger";
import {
  applyClickHouseMigrations,
  startClickHouseContainer,
  getClickHouseTestClient,
  stopClickHouseContainer,
} from "../../helpers/clickhouse";

let container: Awaited<ReturnType<typeof startClickHouseContainer>>;
let client: ReturnType<typeof getClickHouseTestClient>;
let service: MetricsService;
const start = new Date("2026-11-19T00:00:00Z");
const end = new Date("2026-11-19T00:05:00Z");
const date = (value: string) => value.replace("T", " ").replace("Z", "");
const request = { appId: "test", start, end };

beforeAll(async () => {
  container = await startClickHouseContainer();
  client = getClickHouseTestClient(container);
  await applyClickHouseMigrations(client);
  service = new MetricsService(client, createTestLogger() as never);
  const metrics = {
    app_id: "test",
    received_at: date(start.toISOString()),
    expires_at: "2036-01-01 00:00:00",
    metric_unit: "1",
    service_name: "checkout",
    deployment_environment: "production",
    scope_name: "test",
    start_time: date(start.toISOString()),
    resource_attributes: { instance: "one" },
    attributes: { queue: "payments" },
    flags: 0,
  };
  const time = (value: string) => `2026-11-19 ${value}`;
  await client.insert({
    table: "metrics_raw",
    format: "JSONEachRow",
    values: [
      {
        ...metrics,
        metric_name: "queue.depth",
        metric_type: "gauge",
        value_double: 20,
        time: time("00:01:00"),
      },
      {
        ...metrics,
        metric_name: "queue.depth",
        metric_type: "gauge",
        value_double: 40,
        time: time("00:02:00"),
      },
      {
        ...metrics,
        app_id: "other",
        metric_name: "queue.depth",
        metric_type: "gauge",
        value_double: 99999,
        time: time("00:02:00"),
      },
      ...[100, 120, 5, 15].map((value, index) => ({
        ...metrics,
        metric_name: "payment.count",
        metric_type: "sum",
        is_monotonic: true,
        aggregation_temporality: "cumulative",
        value_double: value,
        time: time(index === 0 ? "23:59:00" : `00:0${index}:00`).replace(
          "2026-11-19 23:59",
          "2026-11-18 23:59",
        ),
        start_time: "2026-11-18 00:00:00",
      })),
      ...[3, 7].map((value, index) => ({
        ...metrics,
        metric_name: "delta.count",
        metric_type: "sum",
        is_monotonic: true,
        aggregation_temporality: "delta",
        value_double: value,
        time: time(`00:0${index + 1}:00`),
      })),
      ...[1, 2].map((index) => ({
        ...metrics,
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
        metric_name: "cumulative.hist",
        metric_type: "histogram",
        aggregation_temporality: "cumulative",
        histogram_count: 4 * index,
        histogram_sum: 400 * index,
        histogram_bucket_counts: [index, 2 * index, index],
        histogram_explicit_bounds: [100, 200],
        time: time(index === 1 ? "23:59:00" : "00:02:00").replace(
          "2026-11-19 23:59",
          "2026-11-18 23:59",
        ),
        start_time: "2026-11-18 00:00:00",
      })),
      {
        ...metrics,
        metric_name: "container.cpu.utilization",
        metric_type: "gauge",
        value_double: 0.8,
        container_id: "container-one",
        container_name: "worker",
        entity_kind: "container",
        time: time("00:02:00"),
      },
      {
        ...metrics,
        metric_name: "container.memory.usage.total",
        metric_type: "gauge",
        value_int: 200,
        container_id: "container-one",
        container_name: "worker",
        entity_kind: "container",
        time: time("00:02:00"),
      },
      {
        ...metrics,
        metric_name: "container.memory.usage.limit",
        metric_type: "gauge",
        value_int: 1000,
        container_id: "container-one",
        container_name: "worker",
        entity_kind: "container",
        time: time("00:02:00"),
      },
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
      received_at: date(start.toISOString()),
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
});
afterAll(async () => {
  if (container) await stopClickHouseContainer(container, client);
});
const value = async (
  name: string,
  aggregation: Parameters<typeof queryMetric>[1]["aggregation"],
) => (await queryMetric(client, { ...request, name, aggregation }))[0]?.value;

test("request metrics, container metrics and ingested metrics share the catalog and explorer", async () => {
  const catalog = await service.getMetricCatalog(
    {
      time: {
        kind: "range",
        start: start.toISOString(),
        end: end.toISOString(),
      },
    },
    { appId: "test" },
  );
  expect(catalog.success).toBe(true);
  if (!catalog.success) throw new Error(catalog.error);
  expect(
    catalog.data.catalog.find((item) => item.name === "$request.count")?.points,
  ).toBe(4);
  for (const metric of derivedMetrics)
    expect(catalog.data.catalog.some((item) => item.name === metric.name)).toBe(
      true,
    );
  expect(catalog.data.catalog.some((item) => item.name === "queue.depth")).toBe(
    true,
  );
  expect(
    catalog.data.catalog.some(
      (item) => item.name === "orvo.container.cpu.utilization",
    ),
  ).toBe(false);
  for (const name of [
    "$request.count",
    "$request.duration",
    "$request.error_rate",
    "queue.depth",
    "payment.count",
    "latency.hist",
  ]) {
    const metric = catalog.data.catalog.find((item) => item.name === name)!;
    const result = await service.getMetricsExplorer(
      {
        time: {
          kind: "range",
          start: start.toISOString(),
          end: end.toISOString(),
        },
        metricName: name,
        aggregation: getDefaultMetricAggregation(metric),
        groupBy: "service",
        bucketCount: 10,
      },
      { appId: "test" },
    );
    expect(result.success, JSON.stringify(result)).toBe(true);
    if (result.success) expect(result.data.series.length).toBeGreaterThan(0);
  }
});

test("derived metrics measure incoming requests and exclude internal, client, and consumer spans", async () => {
  expect(await value("$request.count", "total")).toBe(4);
  expect(await value("$request.count", "rate_per_min")).toBeCloseTo(0.8);
  expect(await value("$request.error_count", "total")).toBe(1);
  expect(await value("$request.error_rate", "avg")).toBe(25);
  expect(await value("$request.success_rate", "avg")).toBeUndefined();
  expect(await value("$request.duration", "avg")).toBe(250);
  expect(await value("$request.duration", "max")).toBe(400);
  expect(await value("$request.apdex", "avg")).toBeUndefined();
  expect(await value("container.cpu.utilization", "avg")).toBe(0.8);
  expect(
    await value("orvo.container.memory.utilization", "avg"),
  ).toBeUndefined();
  expect(
    await value("orvo.container.reporting_age", "current"),
  ).toBeUndefined();
  expect(
    await queryMetric(client, {
      ...request,
      name: "$request.count",
      aggregation: "total",
      appId: "missing",
    }),
  ).toEqual([]);
});

test("counter resets and delta temporality are evaluated per series", async () => {
  expect(await value("payment.count", "increase")).toBe(35);
  expect(await value("payment.count", "rate_per_min")).toBe(7);
  expect(await value("delta.count", "increase")).toBe(10);
  expect(await value("payment.count", "total")).toBe(15);
});

test("histogram averages, counts and percentiles use interval bucket distributions", async () => {
  expect(await value("latency.hist", "avg")).toBe(100);
  expect(await value("latency.hist", "count")).toBe(8);
  expect(await value("latency.hist", "p50")).toBe(150);
  expect(await value("latency.hist", "p95")).toBe(200);
  expect(await value("cumulative.hist", "count")).toBe(4);
  expect(await value("cumulative.hist", "avg")).toBe(100);
  expect(await value("cumulative.hist", "p50")).toBe(150);
});

test("service, environment, and resource attributes are discoverable and filter through the same API", async () => {
  const keys = await service.getAlertMetricOptions(
    { kind: "attributeKeys", metricName: "queue.depth" },
    { appId: "test" },
  );
  expect(keys.success).toBe(true);
  if (!keys.success) throw new Error(keys.error);
  expect(keys.data.values.map((item) => item.value)).toEqual(
    expect.arrayContaining([
      "service.name",
      "deployment.environment",
      "instance",
      "queue",
    ]),
  );
  for (const [key, expected] of [
    ["service.name", "checkout"],
    ["deployment.environment", "production"],
    ["instance", "one"],
  ]) {
    const options = await service.getAlertMetricOptions(
      { kind: "attributeValues", metricName: "queue.depth", attributeKey: key },
      { appId: "test" },
    );
    expect(
      options.success &&
        options.data.values.some((item) => item.value === expected),
    ).toBe(true);
    const rows = await queryMetric(client, {
      ...request,
      name: "queue.depth",
      aggregation: "avg",
      attributes: { [key]: { include: [expected], exclude: [] } },
    });
    expect(rows[0]?.value).toBe(30);
  }
  expect(
    await queryMetric(client, {
      ...request,
      name: "$request.count",
      aggregation: "total",
      attributes: { "service.name": { include: ["background"], exclude: [] } },
    }),
  ).toEqual([]);
  const requests = await queryMetric(client, {
    ...request,
    name: "$request.count",
    aggregation: "total",
    attributes: {
      "service.name": { include: ["checkout"], exclude: [] },
      "deployment.environment": { include: ["production"], exclude: [] },
    },
  });
  expect(requests[0]?.value).toBe(4);
});

test("cumulative series use their previous point even when it is days before the window", async () => {
  const point = (
    series: string,
    time: string,
    extra: Record<string, unknown>,
  ) => ({
    app_id: "test",
    received_at: "2026-11-19 00:00:00",
    expires_at: "2036-01-01 00:00:00",
    metric_unit: "1",
    service_name: "checkout",
    deployment_environment: "production",
    scope_name: "test",
    resource_attributes: { instance: "one" },
    attributes: { series },
    flags: 0,
    aggregation_temporality: "cumulative",
    start_time: "2026-11-01 00:00:00",
    time,
    ...extra,
  });
  const counter = {
    metric_name: "history.count",
    metric_type: "sum",
    is_monotonic: true,
  };
  const histogram = {
    metric_name: "history.hist",
    metric_type: "histogram",
    histogram_explicit_bounds: [100, 200],
  };
  await client.insert({
    table: "metrics_raw",
    format: "JSONEachRow",
    values: [
      // Previous point nine days earlier: 70 - 50.
      point("old", "2026-11-10 00:00:00", { ...counter, value_double: 50 }),
      point("old", "2026-11-19 00:01:00", { ...counter, value_double: 70 }),
      // Reset after a long gap counts the new value.
      point("reset", "2026-11-10 00:00:00", { ...counter, value_double: 100 }),
      point("reset", "2026-11-19 00:03:00", { ...counter, value_double: 30 }),
      // First windowed point is delta.
      point("delta", "2026-11-10 00:00:00", { ...counter, value_double: 10 }),
      point("delta", "2026-11-19 00:02:00", {
        ...counter,
        value_double: 3,
        aggregation_temporality: "delta",
      }),
      // Started inside the window; an old point with the same start_time still counts: 45 - 40.
      ...[
        ["2026-11-10 00:00:00", 40],
        ["2026-11-19 00:02:00", 45],
      ].map(([time, value]) =>
        point("restarted", time as string, {
          ...counter,
          service_name: "restarted",
          start_time: "2026-11-19 00:00:30",
          value_double: value,
        }),
      ),
      point("old", "2026-11-10 00:00:00", {
        ...histogram,
        histogram_count: 4,
        histogram_sum: 400,
        histogram_bucket_counts: [1, 2, 1],
      }),
      point("old", "2026-11-19 00:02:00", {
        ...histogram,
        histogram_count: 8,
        histogram_sum: 800,
        histogram_bucket_counts: [2, 4, 2],
      }),
    ],
  });
  const rows = await queryMetric(client, {
    ...request,
    name: "history.count",
    aggregation: "increase",
    groupBy: "service",
  });
  expect(
    Object.fromEntries(rows.map((row) => [row.group_key, row.value])),
  ).toEqual({ checkout: 53, restarted: 5 });
  expect(await value("history.hist", "count")).toBe(4);
  expect(await value("history.hist", "avg")).toBe(100);

  const range = {
    kind: "range" as const,
    start: start.toISOString(),
    end: end.toISOString(),
  };
  const counterView = await service.getMetricsExplorer(
    {
      time: range,
      metricName: "history.count",
      aggregation: "rate_per_min",
      groupBy: "service",
      bucketCount: 10,
    },
    { appId: "test" },
  );
  expect(counterView.success).toBe(true);
  if (!counterView.success) throw new Error(counterView.error);
  expect(counterView.data.catalog[0]?.lastValue).toBeCloseTo(58 / 5);
  expect(counterView.data.series.map((item) => item.name).sort()).toEqual([
    "checkout",
    "restarted",
  ]);

  const histView = await service.getMetricsExplorer(
    {
      time: range,
      metricName: "history.hist",
      aggregation: "p50",
      groupBy: "service",
      bucketCount: 10,
    },
    { appId: "test" },
  );
  expect(histView.success).toBe(true);
  if (!histView.success) throw new Error(histView.error);
  expect(histView.data.catalog[0]?.lastValue).toBe(150);

  const emptyView = await service.getMetricsExplorer(
    {
      time: {
        kind: "range",
        start: "2026-11-15T00:00:00.000Z",
        end: "2026-11-15T01:00:00.000Z",
      },
      metricName: "history.count",
      aggregation: "increase",
      groupBy: "service",
      bucketCount: 10,
    },
    { appId: "test" },
  );
  expect(emptyView.success).toBe(true);
  if (!emptyView.success) throw new Error(emptyView.error);
  expect(emptyView.data.catalog[0]?.lastValue).toBeNull();
  expect(emptyView.data.series).toEqual([]);

  const emptyHistCount = await service.getMetricsExplorer(
    {
      time: {
        kind: "range",
        start: "2026-11-15T00:00:00.000Z",
        end: "2026-11-15T01:00:00.000Z",
      },
      metricName: "history.hist",
      aggregation: "count",
      groupBy: "service",
      bucketCount: 10,
    },
    { appId: "test" },
  );
  expect(emptyHistCount.success).toBe(true);
  if (!emptyHistCount.success) throw new Error(emptyHistCount.error);
  expect(emptyHistCount.data.catalog[0]?.lastValue).toBeNull();
  expect(emptyHistCount.data.series).toEqual([]);

  const currentGauge = await service.getMetricsExplorer(
    {
      time: range,
      metricName: "queue.depth",
      aggregation: "current",
      groupBy: "service",
      bucketCount: 10,
    },
    { appId: "test" },
  );
  expect(currentGauge.success).toBe(true);
  if (!currentGauge.success) throw new Error(currentGauge.error);
  expect(currentGauge.data.catalog[0]?.lastValue).toBe(40);

  const totalCounter = await service.getMetricsExplorer(
    {
      time: range,
      metricName: "payment.count",
      aggregation: "total",
      groupBy: "service",
      bucketCount: 10,
    },
    { appId: "test" },
  );
  expect(totalCounter.success).toBe(true);
  if (!totalCounter.success) throw new Error(totalCounter.error);
  expect(totalCounter.data.catalog[0]?.lastValue).toBe(15);

  // Cross-bucket histogram boundary conflict must still fail via shared summary.
  await client.insert({
    table: "metrics_raw",
    format: "JSONEachRow",
    values: [
      point("b1", "2026-11-19 00:01:00", {
        metric_name: "bounds.conflict",
        metric_type: "histogram",
        aggregation_temporality: "delta",
        histogram_count: 2,
        histogram_sum: 200,
        histogram_bucket_counts: [1, 1, 0],
        histogram_explicit_bounds: [100, 200],
      }),
      point("b2", "2026-11-19 00:04:00", {
        service_name: "worker",
        metric_name: "bounds.conflict",
        metric_type: "histogram",
        aggregation_temporality: "delta",
        histogram_count: 2,
        histogram_sum: 200,
        histogram_bucket_counts: [1, 1, 0, 0],
        histogram_explicit_bounds: [50, 100, 200],
      }),
    ],
  });
  const boundsConflict = await service.getMetricsExplorer(
    {
      time: range,
      metricName: "bounds.conflict",
      aggregation: "p95",
      groupBy: "service",
      bucketCount: 10,
    },
    { appId: "test" },
  );
  expect(boundsConflict.success).toBe(false);

  // Shared GROUPING SETS queries must override force_grouping_standard_compatibility=0 profiles.
  const invertedClient = getClickHouseClient({
    url: container.getConnectionUrl(),
    clickhouse_settings: { force_grouping_standard_compatibility: 0 },
  });
  try {
    const invertedService = new MetricsService(
      invertedClient,
      createTestLogger() as never,
    );
    const invertedCounter = await invertedService.getMetricsExplorer(
      {
        time: range,
        metricName: "history.count",
        aggregation: "rate_per_min",
        groupBy: "service",
        bucketCount: 10,
      },
      { appId: "test" },
    );
    expect(invertedCounter.success).toBe(true);
    if (!invertedCounter.success) throw new Error(invertedCounter.error);
    expect(invertedCounter.data.catalog[0]?.lastValue).toBeCloseTo(58 / 5);
    expect(invertedCounter.data.series.map((item) => item.name).sort()).toEqual(
      ["checkout", "restarted"],
    );

    const invertedHist = await invertedService.getMetricsExplorer(
      {
        time: range,
        metricName: "history.hist",
        aggregation: "p50",
        groupBy: "service",
        bucketCount: 10,
      },
      { appId: "test" },
    );
    expect(invertedHist.success).toBe(true);
    if (!invertedHist.success) throw new Error(invertedHist.error);
    expect(invertedHist.data.catalog[0]?.lastValue).toBe(150);

    const invertedGauge = await invertedService.getMetricsExplorer(
      {
        time: range,
        metricName: "queue.depth",
        aggregation: "avg",
        groupBy: "service",
        bucketCount: 10,
      },
      { appId: "test" },
    );
    expect(invertedGauge.success).toBe(true);
    if (!invertedGauge.success) throw new Error(invertedGauge.error);
    expect(invertedGauge.data.catalog[0]?.lastValue).toBe(30);
  } finally {
    await invertedClient.close();
  }
});

test("metric definitions reflect retained rows and stay isolated after deletion", async () => {
  const point = {
    metric_name: "definition.retention",
    metric_type: "gauge",
    metric_unit: "1",
    service_name: "checkout",
    time: "2026-11-19 00:01:00",
    start_time: "2026-11-19 00:00:00",
    received_at: "2026-11-19 00:01:00",
    expires_at: "2036-01-01 00:00:00",
    value_double: 42,
  };
  const lookup = (appId = "definition-test") =>
    service.getMetricsExplorer(
      {
        metricName: point.metric_name,
        aggregation: "avg",
        time: {
          kind: "range",
          start: start.toISOString(),
          end: end.toISOString(),
        },
      },
      { appId },
    );
  await client.command({ query: "SYSTEM STOP MERGES metrics_raw" });
  try {
    await client.insert({
      table: "metrics_raw",
      format: "JSONEachRow",
      values: [
        { ...point, app_id: "definition-test" },
        {
          ...point,
          app_id: "definition-other",
          metric_unit: "ms",
          value_double: 999,
        },
        {
          ...point,
          app_id: "definition-test",
          metric_unit: "ms",
          expires_at: "2020-01-01 00:00:00",
        },
      ],
    });
    // Conflicts count until the raw rows are physically expired.
    expect((await lookup()).success).toBe(false);
    expect((await lookup("definition-other")).success).toBe(true);
  } finally {
    await client.command({ query: "SYSTEM START MERGES metrics_raw" });
  }
  await client.command({
    query:
      "ALTER TABLE metrics_raw MATERIALIZE TTL SETTINGS mutations_sync = 1",
  });
  const retained = await lookup();
  expect(retained.success).toBe(true);
  if (!retained.success) throw new Error(retained.error);
  expect(retained.data.catalog[0]?.lastValue).toBe(42);

  await client.insert({
    table: "metrics_raw",
    format: "JSONEachRow",
    values: [{ ...point, app_id: "definition-test", metric_unit: "bytes" }],
  });
  expect((await lookup()).success).toBe(false);
  await client.command({
    query:
      "ALTER TABLE metrics_raw DELETE WHERE app_id = 'definition-test' AND metric_unit = 'bytes' SETTINGS mutations_sync = 1",
  });
  expect((await lookup()).success).toBe(true);
  await client.command({
    query:
      "ALTER TABLE metrics_raw DELETE WHERE app_id = 'definition-test' SETTINGS mutations_sync = 1",
  });
  expect((await lookup()).success).toBe(false);
  const other = await lookup("definition-other");
  expect(other.success).toBe(true);
  if (!other.success) throw new Error(other.error);
  expect(other.data.catalog[0]?.lastValue).toBe(999);
});
