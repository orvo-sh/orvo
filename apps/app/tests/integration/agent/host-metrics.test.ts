import { afterAll, beforeAll, expect, test } from "vitest";
import { createGetHostTelemetry } from "$lib/server/services/agent/methods/get-host-telemetry";
import { createGetHost } from "$lib/server/services/agent/methods/get-host";
import { createTestLogger } from "../../helpers/logger";
import {
  applyClickHouseMigrations,
  getClickHouseTestClient,
  startClickHouseContainer,
  stopClickHouseContainer,
} from "../../helpers/clickhouse";
import {
  clickhouseMigrationsDir,
  readSqlMigration,
  splitStatements,
} from "../../helpers/migrations";

let container: Awaited<ReturnType<typeof startClickHouseContainer>>;
let client: ReturnType<typeof getClickHouseTestClient>;
let now: number;
const installation = {
  id: "installation-1",
  appId: "app-1",
  hostId: "host-1",
  hostName: "original-host",
  agentVersion: "0.0.1",
  architecture: "amd64",
  operatingSystem: "linux",
  createdAt: new Date(),
};
const db = {
  select: () => ({
    from: () => ({
      where: () =>
        Object.assign([installation, { hostId: "old-host" }], {
          limit: async () => [installation],
        }),
    }),
  }),
};
const metric = (
  id: string,
  hostName: string,
  time: number,
  appId = "app-1",
  hostId = "host-1",
) => ({
  id,
  app_id: appId,
  ingestion_key_id: "key-1",
  entity_kind: "host",
  host_id: hostId,
  host_name: hostName,
  host_arch: "amd64",
  os_type: "linux",
  deployment_environment: "production",
  metric_name: "system.cpu.utilization",
  metric_type: "gauge",
  metric_unit: "1",
  attributes: { state: "idle" },
  resource_attributes: { "orvo.agent.version": "0.0.1" },
  value_double: 0.75,
  value_int: null,
  time: new Date(time).toISOString().replace("T", " ").replace("Z", ""),
  received_at: new Date(now).toISOString().replace("T", " ").replace("Z", ""),
  expires_at: new Date(now + 86400000)
    .toISOString()
    .replace("T", " ")
    .replace("Z", ""),
});

beforeAll(async () => {
  // Match the server version that rejected the aggregate-state TTL expression.
  container = await startClickHouseContainer(
    "clickhouse/clickhouse-server:25.3",
  );
  client = getClickHouseTestClient(container);
  const initial = await readSqlMigration(
    clickhouseMigrationsDir,
    "0000_initial_schema.sql",
  );
  for (const query of splitStatements(initial)) await client.command({ query });
  // Starting the database under concurrent CI load can exceed the live metric window.
  now = Date.now();
  await client.insert({
    table: "metrics_raw",
    format: "JSONEachRow",
    values: [
      metric("before-migration", "backfilled-host", now - 5000),
      metric("other-app", "private-host", now, "app-2"),
      metric("revoked-host", "revoked-host", now, "app-1", "revoked-host"),
      metric("old-report", "old-host", now - 8 * 86400000, "app-1", "old-host"),
    ],
  });
  await applyClickHouseMigrations(client);
});

afterAll(async () => {
  if (container) await stopClickHouseContainer(container, client);
});

test("host migration works on ClickHouse 25.3 and backfills existing host metrics", async () => {
  const getHostTelemetry = createGetHostTelemetry({
    db: db as never,
    clickhouse: client,
    logger: createTestLogger() as never,
  });
  const result = await getHostTelemetry({ appId: "app-1" });
  expect(result).toMatchObject({
    success: true,
    data: {
      hosts: expect.arrayContaining([
        expect.objectContaining({
          hostName: "backfilled-host",
          reporting: true,
          cpuUtilization: 25,
          memoryUtilization: null,
          load1m: null,
          diskUsedBytes: null,
        }),
        expect.objectContaining({
          hostName: "old-host",
          reporting: false,
          lastSeen: new Date(now - 8 * 86400000).toISOString(),
          cpuUtilization: null,
        }),
      ]),
    },
  });
  expect(JSON.stringify(result)).not.toContain("private-host");
  expect(JSON.stringify(result)).not.toContain("revoked-host");
});

test("new host reports update the materialized state used by the list and detail pages", async () => {
  const diskTime = Math.floor((now - 45 * 60_000) / 60_000) * 60_000;
  await client.insert({
    table: "metrics_raw",
    format: "JSONEachRow",
    values: [
      metric("after-migration", "current-host", now - 1000),
      {
        ...metric("disk-history", "current-host", diskTime),
        metric_name: "system.filesystem.usage",
        attributes: { device: "/dev/sda", mode: "rw", state: "used" },
        value_double: 1024,
      },
    ],
  });
  const dependencies = {
    db: db as never,
    clickhouse: client,
    logger: createTestLogger() as never,
  };
  const result = await createGetHostTelemetry(dependencies)({ appId: "app-1" });
  expect(result).toMatchObject({
    success: true,
    data: {
      hosts: expect.arrayContaining([
        expect.objectContaining({
          hostName: "current-host",
          reporting: true,
          cpuUtilization: 25,
          lastSeen: new Date(now - 1000).toISOString(),
        }),
      ]),
    },
  });
  const detail = await createGetHost(dependencies)(
    { id: installation.id, time: "1h" },
    { appId: "app-1" },
  );
  expect(detail).toMatchObject({
    success: true,
    data: {
      host: { hostName: "original-host" },
    },
  });
  if (!detail.success) throw new Error(detail.error);

  const detailMetrics = await detail.data.metrics;
  expect(detailMetrics).toMatchObject({
    success: true,
    data: {
      hostName: "current-host",
      reporting: true,
      cpuUtilization: 25,
      memoryUtilization: null,
      load1m: null,
      diskUsedBytes: null,
    },
  });
  if (!detailMetrics.success) throw new Error(detailMetrics.error);
  expect(
    detailMetrics.data.series.find(
      (point) => Date.parse(point.timestamp) === diskTime,
    ),
  ).toMatchObject({ cpuUtilization: null, diskUsedBytes: 1024 });
});
