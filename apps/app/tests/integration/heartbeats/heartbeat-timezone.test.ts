import { eq } from "@repo/db";
import { organization } from "@repo/db/schema";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { getDb, getDbClient } from "@repo/db";
import {
  heartbeatMonitor,
  heartbeatMonitorDestination,
  notificationDestination,
} from "@repo/db/schema";
import { HeartbeatService } from "$lib/server/services/heartbeat";
import { IncidentService } from "$lib/server/services/incident";
import { getClickHouseClient } from "@repo/clickhouse";
import { createGetHeartbeatCheckInHistory } from "$lib/server/services/heartbeat/methods/get-heartbeat-check-in-history";
import { createApp, createOrganization } from "../../helpers/app-fixtures";
import { createTestLogger } from "../../helpers/logger";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";
import {
  applyClickHouseMigrations,
  startClickHouseContainer,
  getClickHouseTestClient,
  stopClickHouseContainer,
} from "../../helpers/clickhouse";

let postgres: Awaited<ReturnType<typeof startPostgresContainer>>;
let clickhouse: Awaited<ReturnType<typeof startClickHouseContainer>>;
let db: ReturnType<typeof getDb>;
let client: ReturnType<typeof getClickHouseTestClient>;
let appId: string;
const checkedInAt = new Date(Date.now() - 3000);

beforeAll(async () => {
  [postgres, clickhouse] = await Promise.all([
    startPostgresContainer(),
    startClickHouseContainer(),
  ]);
  db = getDb(postgres.getConnectionUri());
  client = getClickHouseTestClient(clickhouse);
  await Promise.all([
    applyPostgresMigrations(db),
    applyClickHouseMigrations(client),
  ]);
  const org = await createOrganization(db);
  const app = await createApp(db, { organizationId: org.id });
  appId = app.id;
  await db.insert(heartbeatMonitor).values({
    id: "timezone-monitor",
    appId,
    name: "Timezone check",
    token: "timezone-secret",
    expectedEverySeconds: 300,
    graceSeconds: 60,
    lastCheckInAt: checkedInAt,
    createdAt: new Date(checkedInAt.getTime() - 60000),
  });
  await client.insert({
    table: "heartbeat_checkins",
    format: "JSONEachRow",
    values: [
      {
        id: "timezone-check-in",
        app_id: appId,
        heartbeat_monitor_id: "timezone-monitor",
        checked_in_at: checkedInAt
          .toISOString()
          .replace("T", " ")
          .replace("Z", ""),
      },
    ],
  });
});
afterAll(async () => {
  if (postgres) {
    await getDbClient(postgres.getConnectionUri()).end();
    await stopPostgresContainer(postgres);
  }
  if (clickhouse) await stopClickHouseContainer(clickhouse, client);
});

test("a fresh check-in has the same timestamp in history and monitor state on a UTC+2 server", async () => {
  const timezone = process.env.TZ;
  const rawClient = getClickHouseClient({ url: clickhouse.getConnectionUrl() });
  const simpleClient = new Proxy(rawClient, {
    get(target, property, receiver) {
      if (property === "query")
        return (params: Parameters<typeof rawClient.query>[0]) =>
          target.query({
            ...params,
            clickhouse_settings: {
              ...params.clickhouse_settings,
              date_time_output_format: "simple",
            },
          });
      return Reflect.get(target, property, receiver);
    },
  });
  try {
    process.env.TZ = "Africa/Harare";
    for (const source of [client, simpleClient]) {
      const getHistory = createGetHeartbeatCheckInHistory({
        db,
        clickhouse: source,
        logger: createTestLogger() as never,
      });
      const result = await getHistory("timezone-monitor", { appId });
      expect(result.success).toBe(true);
      if (!result.success) throw new Error(result.error);
      expect(
        result.data.history.recentCheckIns[0].checkedInAt.toISOString(),
      ).toBe(checkedInAt.toISOString());
      expect(
        result.data.history.buckets.some((bucket) => bucket.count === 1),
      ).toBe(true);
      const monitor = await db.query.heartbeatMonitor.findFirst({
        where: (monitor, { eq }) => eq(monitor.id, "timezone-monitor"),
      });
      expect(monitor!.lastCheckInAt!.getTime()).toBe(
        result.data.history.recentCheckIns[0].checkedInAt.getTime(),
      );
    }
  } finally {
    await simpleClient.close();
    if (timezone === undefined) delete process.env.TZ;
    else process.env.TZ = timezone;
  }
});

test("history groups check-in bursts into the latest thirty configured intervals", async () => {
  const intervalMs = 300000;
  const anchor = new Date(Date.now() - 40 * intervalMs - 12345);
  const times = [1000, 2000, 3000].map(
    (offset) => new Date(anchor.getTime() + 38 * intervalMs + offset),
  );
  times.push(new Date(anchor.getTime() + 39 * intervalMs + 1000));
  await db.insert(heartbeatMonitor).values({
    id: "interval-monitor",
    appId,
    name: "Interval check",
    token: "interval-secret",
    expectedEverySeconds: 300,
    graceSeconds: 60,
    createdAt: anchor,
    lastCheckInAt: times.at(-1),
  });
  await client.insert({
    table: "heartbeat_checkins",
    format: "JSONEachRow",
    values: times.map((time, index) => ({
      id: `interval-check-in-${index}`,
      app_id: appId,
      heartbeat_monitor_id: "interval-monitor",
      checked_in_at: time.toISOString().replace("T", " ").replace("Z", ""),
    })),
  });
  const service = createGetHeartbeatCheckInHistory({
    db,
    clickhouse: client,
    logger: createTestLogger() as never,
  });
  const result = await service("interval-monitor", { appId });
  expect(result.success).toBe(true);
  if (!result.success) throw new Error(result.error);
  const { buckets } = result.data.history;
  expect(buckets).toHaveLength(30);
  expect(buckets[0].startAt.getTime()).toBe(anchor.getTime() + 11 * intervalMs);
  expect(buckets.at(-3)?.count).toBe(3);
  expect(buckets.at(-2)?.count).toBe(1);
  expect(buckets.at(-1)?.status).toBe("pending");
  expect(buckets.filter((bucket) => bucket.status === "healthy")).toHaveLength(
    2,
  );
  expect(buckets.filter((bucket) => bucket.status === "missed")).toHaveLength(
    0,
  );
});

test("grace stays quiet, deadline opens one incident, and a check-in queues one recovery", async () => {
  const org = await createOrganization(db);
  const app = await createApp(db, { organizationId: org.id });
  const monitorId = "lifecycle-monitor";
  const token = "heartbeat-lifecycle-token";
  const started = new Date("2026-06-28T10:00:00.000Z");
  const destinationId = "lifecycle-destination";
  await db.insert(heartbeatMonitor).values({
    id: monitorId,
    appId: app.id,
    name: "Backup monitor",
    token,
    expectedEverySeconds: 60,
    graceSeconds: 30,
    status: "healthy",
    lastCheckInAt: started,
  });
  await db.insert(notificationDestination).values({
    id: destinationId,
    appId: app.id,
    kind: "email",
    name: "On-call",
    emailRecipients: ["oncall@example.com"],
  });
  await db.insert(heartbeatMonitorDestination).values({
    heartbeatMonitorId: monitorId,
    destinationId,
  });
  const logger = createTestLogger() as never;
  const service = new HeartbeatService(
    db,
    client,
    logger,
    new IncidentService(db, logger),
    {
      appBaseUrl: "http://localhost",
      ingestBaseUrl: "http://localhost",
    },
  );
  const incidents = () =>
    db.query.incident.findMany({
      where: (row, { eq }) => eq(row.appId, app.id),
    });
  const deliveries = () =>
    db.query.notificationDelivery.findMany({
      where: (row, { eq }) => eq(row.appId, app.id),
    });

  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date(started.getTime() + 89_999));
    expect((await service.evaluateDueMonitors()).success).toBe(true);
    const inGrace = await db.query.heartbeatMonitor.findFirst({
      where: (row, { eq }) => eq(row.id, monitorId),
    });
    expect(inGrace?.status).toBe("grace");
    expect(await incidents()).toEqual([]);
    expect(await deliveries()).toEqual([]);

    vi.setSystemTime(new Date(started.getTime() + 90_001));
    expect((await service.evaluateDueMonitors()).success).toBe(true);
    expect((await service.evaluateDueMonitors()).success).toBe(true);
    expect(await incidents()).toMatchObject([
      { sourceId: monitorId, status: "open" },
    ]);
    expect(await deliveries()).toMatchObject([
      { eventType: "heartbeat.missed" },
    ]);

    expect(
      await service.recordHeartbeatCheckInBySecret({ secretToken: token }),
    ).toMatchObject({
      success: true,
      data: { recovered: true },
    });
    expect(
      await service.recordHeartbeatCheckInBySecret({ secretToken: token }),
    ).toMatchObject({
      success: true,
      data: { recovered: false },
    });
    expect(await incidents()).toMatchObject([
      { sourceId: monitorId, status: "resolved" },
    ]);
    expect((await deliveries()).map((row) => row.eventType).sort()).toEqual([
      "heartbeat.missed",
      "heartbeat.recovered",
    ]);
  } finally {
    vi.useRealTimers();
  }
});

test("self-hosted heartbeat check-ins and missed incidents work without a subscription", async () => {
  const org = await createOrganization(db);
  await db
    .update(organization)
    .set({ billingPlan: null, billingStatus: null })
    .where(eq(organization.id, org.id));
  const target = await createApp(db, { organizationId: org.id });
  const logger = createTestLogger() as never;
  const config = {
    ingestBaseUrl: "http://localhost:4318",
    appBaseUrl: "http://localhost:3000",
  };
  const cloud = new HeartbeatService(
    db,
    client,
    logger,
    new IncidentService(db, logger),
    config,
  );
  const selfHosted = new HeartbeatService(
    db,
    client,
    logger,
    new IncidentService(db, logger),
    { ...config, subscriptionRequired: false },
  );
  await db
    .insert(heartbeatMonitor)
    .values({
      id: "selfhost-monitor",
      appId: target.id,
      name: "Self-hosted monitor",
      token: "selfhost-secret",
      expectedEverySeconds: 60,
      graceSeconds: 10,
    });
  expect(
    (
      await cloud.recordHeartbeatCheckInBySecret({
        secretToken: "selfhost-secret",
      })
    ).success,
  ).toBe(false);
  expect(
    (
      await selfHosted.recordHeartbeatCheckInBySecret({
        secretToken: "selfhost-secret",
      })
    ).success,
  ).toBe(true);
  await db
    .update(heartbeatMonitor)
    .set({ lastCheckInAt: new Date(Date.now() - 600000) })
    .where(eq(heartbeatMonitor.id, "selfhost-monitor"));
  await selfHosted.evaluateDueMonitors();
  const monitor = await db.query.heartbeatMonitor.findFirst({
    where: eq(heartbeatMonitor.id, "selfhost-monitor"),
  });
  expect(monitor?.status).toBe("missed");
  const incident = await db.query.incident.findFirst({
    where: (incident, { eq }) => eq(incident.appId, target.id),
  });
  expect(incident?.status).toBe("open");
});
