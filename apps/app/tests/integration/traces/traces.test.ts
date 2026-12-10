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

const appId = "trace-contract-a";
const otherAppId = "trace-contract-b";
const startTime = new Date("2099-06-28T10:00:00.000Z");
const time = {
  kind: "range" as const,
  start: startTime.toISOString(),
  end: "2099-06-28T10:01:00.000Z",
};
const first = buildSpan({
  appId,
  traceId: "00000000000000000000000000000004",
  spanId: "0000000000000001",
  name: "Checkout request",
  startTime,
});
const second = buildSpan({
  appId,
  traceId: "00000000000000000000000000000003",
  spanId: "0000000000000002",
  name: "Quote shipping",
  startTime,
});
const child = {
  ...buildSpan({
    appId,
    traceId: first.trace_id,
    spanId: "0000000000000003",
    parentSpanId: first.span_id,
    name: "Authorize payment",
    startTime: new Date(startTime.getTime() + 1),
  }),
  status_code: 2,
};
const foreign = buildSpan({
  appId: otherAppId,
  traceId: first.trace_id,
  spanId: "0000000000000004",
  name: "Foreign span from an identical trace ID",
  startTime,
});

let container: StartedClickHouse;
let clickhouse: ClickHouse;
let traces: TracesService;

beforeAll(async () => {
  container = await startClickHouseContainer();
  clickhouse = getClickHouseTestClient(container);
  await applyClickHouseMigrations(clickhouse);
  traces = new TracesService(clickhouse, createTestLogger() as never);

  await insertSpans(clickhouse, [
    first,
    child,
    second,
    foreign,
    buildSpan({
      appId,
      traceId: "00000000000000000000000000000005",
      spanId: "0000000000000005",
      name: "Before the window",
      startTime: new Date(startTime.getTime() - 1),
    }),
    buildSpan({
      appId,
      traceId: "00000000000000000000000000000006",
      spanId: "0000000000000006",
      name: "Different service in the window",
      service: "background",
      startTime,
    }),
  ]);
});

afterAll(async () => {
  if (container) await stopClickHouseContainer(container, clickhouse);
});

test("trace browsing preserves filters and pages through timestamp ties with no duplicates", async () => {
  const input = { time, services: ["checkout"], limit: 1 };
  const firstPage = await traces.getTraces(input, { appId });
  expect(firstPage.success).toBe(true);
  if (!firstPage.success) throw new Error(firstPage.error);
  expect(firstPage.data.traces).toMatchObject([
    { trace_id: first.trace_id, name: first.name, error_count: 1 },
  ]);
  expect(firstPage.data.nextCursor).toBe(first.trace_id);

  const secondPage = await traces.getTraces(
    { ...input, cursor: firstPage.data.nextCursor ?? undefined },
    { appId },
  );
  expect(secondPage).toMatchObject({
    success: true,
    data: {
      traces: [
        { trace_id: second.trace_id, name: second.name, error_count: 0 },
      ],
      nextCursor: null,
    },
  });

  const failing = await traces.getTraces(
    { ...input, statuses: ["error"] },
    { appId },
  );
  expect(failing).toMatchObject({
    success: true,
    data: { traces: [{ trace_id: first.trace_id }], nextCursor: null },
  });
  const empty = await traces.getTraces(
    { ...input, services: ["missing"] },
    { appId },
  );
  expect(empty).toMatchObject({
    success: true,
    data: { traces: [], nextCursor: null },
  });
});

test("trace detail resolves an owned row ID and does not join a different tenant's spans", async () => {
  const result = await traces.getTrace({ id: first.id }, { appId });
  expect(result).toMatchObject({
    success: true,
    data: { spans: [{ span_id: first.span_id }, { span_id: child.span_id }] },
  });
  expect(await traces.getTrace({ id: foreign.id }, { appId })).toMatchObject({
    success: true,
    data: { spans: [] },
  });
});

test("an OTLP trace ID resolves owned spans without leaking a colliding tenant trace", async () => {
  const result = await traces.getTrace({ id: first.trace_id }, { appId });
  expect(result).toMatchObject({
    success: true,
    data: { spans: [{ span_id: first.span_id }, { span_id: child.span_id }] },
  });
});
