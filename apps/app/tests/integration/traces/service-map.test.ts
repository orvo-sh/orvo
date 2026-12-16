import { TracesService } from "$lib/server/services/traces";
import type { ClickHouse } from "@repo/clickhouse";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  applyClickHouseMigrations,
  createTestLogger,
  getClickHouseTestClient,
  startClickHouseContainer,
  stopClickHouseContainer,
  type StartedClickHouse,
} from "../../helpers";
import { buildSpan, insertSpans } from "../../helpers/traces-fixtures";

const appId = "service-map-contract";
const startTime = new Date("2099-06-28T10:00:00.000Z");
const time = {
  kind: "range" as const,
  start: startTime.toISOString(),
  end: "2099-06-28T10:01:00.000Z",
};
let container: StartedClickHouse;
let clickhouse: ClickHouse;
let traces: TracesService;

beforeAll(async () => {
  container = await startClickHouseContainer();
  clickhouse = getClickHouseTestClient(container);
  await applyClickHouseMigrations(clickhouse);
  traces = new TracesService(clickhouse, createTestLogger() as never);
  await insertSpans(clickhouse, [
    {
      ...buildSpan({
        appId,
        traceId: "internal",
        spanId: "caller",
        name: "GET backend",
        startTime,
        service: "frontend",
      }),
      kind: 3,
      span_attributes: { "server.address": "backend.local" },
    },
    {
      ...buildSpan({
        appId,
        traceId: "internal",
        spanId: "receiver",
        parentSpanId: "caller",
        name: "GET /",
        startTime,
        service: "backend",
      }),
      kind: 2,
    },
    {
      ...buildSpan({
        appId,
        traceId: "stripe-1",
        spanId: "client-1",
        name: "POST payment",
        startTime,
        service: "frontend",
      }),
      kind: 3,
      status_code: 2,
      duration_ns: 800_000_000,
      span_attributes: {
        "url.full": "https://api.stripe.com/v1/charges?secret=do-not-expose",
      },
    },
    {
      ...buildSpan({
        appId,
        traceId: "stripe-2",
        spanId: "client-2",
        name: "POST payment",
        startTime,
        service: "backend",
      }),
      kind: 3,
      duration_ns: 200_000_000,
      span_attributes: { "server.address": "API.STRIPE.COM" },
    },
    {
      ...buildSpan({
        appId,
        traceId: "queue",
        spanId: "producer",
        name: "publish",
        startTime,
        service: "backend",
      }),
      kind: 4,
      span_attributes: {
        "messaging.system": "kafka",
        "server.address": "broker.internal",
      },
    },
    // A foreign receiver with colliding IDs must neither leak nor hide the external call.
    {
      ...buildSpan({
        appId: "foreign-map",
        traceId: "stripe-1",
        spanId: "foreign",
        parentSpanId: "client-1",
        name: "foreign",
        startTime,
        service: "secret-foreign-service",
      }),
      kind: 2,
    },
    // A receiver outside the selected window must not create an internal edge.
    {
      ...buildSpan({
        appId,
        traceId: "stripe-2",
        spanId: "later",
        parentSpanId: "client-2",
        name: "later",
        startTime: new Date(startTime.getTime() + 120_000),
        service: "outside-window",
      }),
      kind: 2,
    },
    {
      ...buildSpan({
        appId,
        traceId: "db",
        spanId: "database",
        name: "SELECT",
        startTime,
        service: "backend",
      }),
      kind: 3,
      span_attributes: {
        "db.system.name": "postgresql",
        "server.address": "db.internal",
        "server.port": "5432",
      },
    },
    {
      ...buildSpan({
        appId,
        traceId: "legacy",
        spanId: "legacy",
        name: "legacy HTTP",
        startTime,
        service: "backend",
      }),
      kind: 3,
      span_attributes: {
        "http.url":
          "https://user:password@legacy.example.com:8443/private?token=secret",
      },
    },
    {
      ...buildSpan({
        appId,
        traceId: "unknown",
        spanId: "unknown",
        name: "not a dependency",
        startTime,
        service: "backend",
      }),
      kind: 1,
      span_attributes: { "url.full": "https://ignore.example.com" },
    },
    {
      ...buildSpan({
        appId,
        traceId: "no-address",
        spanId: "no-address",
        name: "unidentified client",
        startTime,
        service: "backend",
      }),
      kind: 3,
    },
  ]);
});
afterAll(async () => {
  if (container) await stopClickHouseContainer(container, clickhouse);
});

test("the service map exposes scoped observed dependencies, deduplicates traced receivers and strips URL secrets", async () => {
  const result = await traces.getServiceGraph({ time }, { appId });
  if (!result.success) throw new Error(result.error);
  expect(result.data.nodes.map((node) => node.name).sort()).toEqual([
    "api.stripe.com",
    "backend",
    "broker.internal",
    "db.internal",
    "frontend",
    "legacy.example.com",
  ]);
  expect(result.data.edges).toContainEqual({
    source: "frontend",
    target: "backend",
    total: 1,
    errors: 0,
    errorRate: 0,
  });
  expect(
    result.data.nodes.find((node) => node.name === "api.stripe.com"),
  ).toMatchObject({
    kind: "external",
    technology: "stripe",
    total: 2,
    errors: 1,
    errorRate: 0.5,
  });
  expect(
    result.data.nodes.find((node) => node.name === "api.stripe.com")
      ?.p95LatencyMs,
  ).toBeGreaterThan(700);
  expect(
    result.data.nodes.find((node) => node.name === "db.internal"),
  ).toMatchObject({ kind: "database", technology: "postgresql", total: 1 });
  expect(
    result.data.nodes.find((node) => node.name === "broker.internal"),
  ).toMatchObject({ kind: "messaging", technology: "kafka", total: 1 });
  expect(
    result.data.edges.filter(
      (edge) => edge.target === "external:external:api.stripe.com",
    ),
  ).toHaveLength(2);
  expect(JSON.stringify(result)).not.toMatch(
    /secret|password|private|charges|backend\.local|ignore\.example|outside-window/,
  );
  const ids = new Set(result.data.nodes.map((node) => node.id));
  expect(
    result.data.edges.every(
      (edge) => ids.has(edge.source) && ids.has(edge.target),
    ),
  ).toBe(true);
  expect(result.data.truncated).toBe(false);
  expect(
    await traces.getServiceGraph({ time }, { appId: "empty-app" }),
  ).toMatchObject({
    success: true,
    data: { nodes: [], edges: [], truncated: false },
  });
});

test("external dependency drill-down finds the calling traces using modern and legacy attributes in the selected app and window", async () => {
  const result = await traces.getTraces(
    {
      time,
      conditions: [
        {
          attribute: "dependency.name",
          operator: "eq",
          value: "api.stripe.com",
        },
      ],
    },
    { appId },
  );
  if (!result.success) throw new Error(result.error);
  expect(result.data.traces.map((trace) => trace.trace_id).sort()).toEqual([
    "stripe-1",
    "stripe-2",
  ]);
  const legacy = await traces.getTraces(
    {
      time,
      conditions: [
        {
          attribute: "dependency.name",
          operator: "eq",
          value: "legacy.example.com",
        },
      ],
    },
    { appId },
  );
  if (!legacy.success) throw new Error(legacy.error);
  expect(legacy.data.traces.map((trace) => trace.trace_id)).toEqual(["legacy"]);
});

test("database HTTP transport is counted once, while a different port remains a separate dependency", async () => {
  const transportApp = "service-map-transport-contract";
  await insertSpans(
    clickhouse,
    [0, 1, 2].flatMap((index): Parameters<typeof insertSpans>[1] => {
      const traceId = `database-transport-${index}`;
      return [
        {
          ...buildSpan({
            appId: transportApp,
            traceId,
            spanId: `db-${index}`,
            name: "clickhouse.query",
            startTime,
            service: "api",
          }),
          kind: 3,
          resource_attributes: { "process.runtime.name": "nodejs" },
          span_attributes: {
            "db.system": "clickhouse",
            "server.address": "clickhouse.internal",
            "server.port": "8123",
          },
        },
        {
          ...buildSpan({
            appId: transportApp,
            traceId,
            spanId: `http-${index}`,
            parentSpanId: `db-${index}`,
            name: "POST",
            startTime,
            service: "api",
          }),
          kind: 3,
          span_attributes:
            index === 1
              ? {
                  "http.request.method": "POST",
                  "http.url":
                    "http://user:password@clickhouse.internal:8123/?secret=hidden",
                }
              : {
                  "http.method": "POST",
                  "net.peer.name": "clickhouse.internal",
                  "net.peer.port": index === 2 ? "9000" : "8123",
                },
        },
        {
          ...buildSpan({
            appId: transportApp,
            traceId,
            spanId: `tcp-${index}`,
            parentSpanId: `http-${index}`,
            name: "tcp.connect",
            startTime,
            service: "api",
          }),
          kind: 3,
          scope_name: "@opentelemetry/instrumentation-net",
          span_attributes: {
            "net.peer.name": "clickhouse.internal",
            "net.peer.port": "8123",
          },
        },
      ];
    }),
  );
  const result = await traces.getServiceGraph(
    { time },
    { appId: transportApp },
  );
  if (!result.success) throw new Error(result.error);
  expect(result.data.nodes.find((node) => node.id === "api")).toMatchObject({
    technology: "nodejs",
  });
  expect(
    result.data.nodes.filter((node) => node.kind !== "service"),
  ).toHaveLength(2);
  expect(
    result.data.nodes.find((node) => node.kind === "database"),
  ).toMatchObject({ technology: "clickhouse", total: 3 });
  expect(
    result.data.nodes.find((node) => node.kind === "external"),
  ).toMatchObject({ total: 1 });
  expect(
    result.data.edges
      .filter((edge) => edge.source === "api")
      .map((edge) => edge.total)
      .sort(),
  ).toEqual([1, 3]);
  expect(JSON.stringify(result)).not.toMatch(/password|secret|hidden/);
});

test("database calls without endpoint metadata and single-label hosts keep their nodes, ingest links and trace drill-downs", async () => {
  const appId = "service-map-database-identities";
  const dependencies: { name: string; attrs: Record<string, string> }[] = [
    { name: "postgresql", attrs: { "db.system": "postgresql" } },
    { name: "clickhouse", attrs: { "db.system.name": "clickhouse" } },
    {
      name: "localhost",
      attrs: { "db.system": "clickhouse", "server.address": "localhost" },
    },
    {
      name: "postgres",
      attrs: {
        "db.system": "postgresql",
        "url.full": "http://user:secret@postgres:5432/private?token=secret",
      },
    },
    {
      name: "127.0.0.1",
      attrs: { "db.system": "clickhouse", "server.address": "127.0.0.1" },
    },
  ];
  await insertSpans(
    clickhouse,
    dependencies.map(({ name, attrs }) => ({
      ...buildSpan({
        appId,
        traceId: `database-${name}`,
        spanId: `call-${name}`,
        name: "database call",
        startTime,
        service: "orvo-ingest",
      }),
      kind: 3,
      span_attributes: attrs,
    })),
  );
  const result = await traces.getServiceGraph({ time }, { appId });
  if (!result.success) throw new Error(result.error);
  expect(result.data.nodes.map((node) => node.name).sort()).toEqual(
    ["orvo-ingest", ...dependencies.map(({ name }) => name)].sort(),
  );
  for (const { name } of dependencies) {
    expect(result.data.edges).toContainEqual({
      source: "orvo-ingest",
      target: `external:database:${name}`,
      total: 1,
      errors: 0,
      errorRate: 0,
    });
    const drilldown = await traces.getTraces(
      {
        time,
        conditions: [
          { attribute: "dependency.name", operator: "eq", value: name },
        ],
      },
      { appId },
    );
    if (!drilldown.success) throw new Error(drilldown.error);
    expect(drilldown.data.traces.map((trace) => trace.trace_id)).toEqual([
      `database-${name}`,
    ]);
  }
  expect(JSON.stringify(result)).not.toMatch(/secret|private|token/);
});

test("a consumed queue sits on the path between publisher and reader, with the direct link kept for collapsed views", async () => {
  const appId = "service-map-queue-path";
  const queue = "external:messaging:172.31.25.46";
  const broker = {
    "messaging.system": "nats",
    "messaging.destination.name": "orvo.telemetry.v1",
    "server.address": "172.31.25.46",
  };
  const span = (
    traceId: string,
    spanId: string,
    service: string,
    kind: number,
    extra: Partial<ReturnType<typeof buildSpan>> = {},
    parentSpanId = "",
  ) => ({
    ...buildSpan({
      appId,
      traceId,
      spanId,
      parentSpanId,
      name: spanId,
      startTime,
      service,
    }),
    kind,
    ...extra,
  });
  await insertSpans(clickhouse, [
    // Consumed publish: the reader failed processing it.
    span("q1", "publish-1", "orvo-ingest", 4, { span_attributes: broker }),
    span(
      "q1",
      "process-1",
      "orvo-telemetry-writer",
      5,
      { status_code: 2 },
      "publish-1",
    ),
    // Not yet consumed: still a publish to the queue.
    span("q2", "publish-2", "orvo-ingest", 4, { span_attributes: broker }),
    // Unrelated synchronous call between the same services stays a plain edge.
    span("h1", "call", "orvo-ingest", 3, {
      span_attributes: { "server.address": "writer.local" },
    }),
    span("h1", "serve", "orvo-telemetry-writer", 2, {}, "call"),
  ]);

  const result = await traces.getServiceGraph({ time }, { appId });
  if (!result.success) throw new Error(result.error);
  expect(result.data.nodes.find((node) => node.id === queue)).toMatchObject({
    kind: "messaging",
    technology: "nats",
    total: 2,
    errors: 0,
  });
  expect(result.data.edges).toContainEqual({
    source: "orvo-ingest",
    target: queue,
    total: 2,
    errors: 0,
    errorRate: 0,
  });
  expect(result.data.edges).toContainEqual({
    source: queue,
    target: "orvo-telemetry-writer",
    total: 1,
    errors: 1,
    errorRate: 1,
  });
  expect(result.data.edges).toContainEqual({
    source: "orvo-ingest",
    target: "orvo-telemetry-writer",
    total: 1,
    errors: 1,
    errorRate: 1,
    via: queue,
  });
  expect(result.data.edges).toContainEqual({
    source: "orvo-ingest",
    target: "orvo-telemetry-writer",
    total: 1,
    errors: 0,
    errorRate: 0,
  });
  const ids = new Set(result.data.nodes.map((node) => node.id));
  expect(
    result.data.edges.every(
      (edge) =>
        ids.has(edge.source) &&
        ids.has(edge.target) &&
        (!edge.via || ids.has(edge.via)),
    ),
  ).toBe(true);
});
