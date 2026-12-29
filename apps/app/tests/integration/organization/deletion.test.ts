import { createResumeDeletions } from "$lib/server/services/organization/methods/resume-deletions";
import { createCanAccessApp } from "$lib/server/services/app/methods/can-access-app";
import { getDb, getDbClient, sql } from "@repo/db";
import { app, member, organization, subscription, user } from "@repo/db/schema";
import { genId } from "@repo/utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type Stripe from "stripe";
import { createSyncStripeSubscriptionState } from "$lib/server/services/billing/shared";
import { createDeleteOrganization } from "$lib/server/services/organization/methods/delete-organization";
import { createDeleteApp } from "$lib/server/services/app/methods/delete-app";
import { createDeleteAppData } from "$lib/server/services/app/methods/delete-app-data";
import { createApp, createOrganization } from "../../helpers/app-fixtures";
import { createTestLogger } from "../../helpers/logger";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";
import {
  applyClickHouseMigrations,
  getClickHouseTestClient,
  startClickHouseContainer,
  stopClickHouseContainer,
} from "../../helpers/clickhouse";

let postgres: Awaited<ReturnType<typeof startPostgresContainer>>;
let clickhouseContainer: Awaited<ReturnType<typeof startClickHouseContainer>>;
let db: ReturnType<typeof getDb>;
let clickhouse: ReturnType<typeof getClickHouseTestClient>;
const logger = createTestLogger() as never;

beforeAll(async () => {
  [postgres, clickhouseContainer] = await Promise.all([
    startPostgresContainer(),
    startClickHouseContainer(),
  ]);
  db = getDb(postgres.getConnectionUri());
  clickhouse = getClickHouseTestClient(clickhouseContainer);
  await Promise.all([
    applyPostgresMigrations(db),
    applyClickHouseMigrations(clickhouse),
  ]);
});
afterAll(async () => {
  if (clickhouseContainer)
    await stopClickHouseContainer(clickhouseContainer, clickhouse);
  if (postgres) {
    await getDbClient(postgres.getConnectionUri()).end();
    await stopPostgresContainer(postgres);
  }
});

const fixture = async () => {
  const org = await createOrganization(db);
  const ownerId = genId("usr");
  const adminId = genId("usr");
  await db.insert(user).values(
    [ownerId, adminId].map((id) => ({
      id,
      name: id,
      email: `${id}@orvo.test`,
    })),
  );
  await db.insert(member).values(
    [ownerId, adminId].map((userId, i) => ({
      id: genId("memb"),
      userId,
      organizationId: org.id,
      role: i ? "admin" : "owner",
      appAccessMode: "all",
      createdAt: new Date(),
    })),
  );
  const currentApp = await createApp(db, { organizationId: org.id });
  return { org, ownerId, adminId, currentApp };
};
const appService = () => ({
  deleteApp: createDeleteApp({
    db,
    logger,
    deleteAppData: createDeleteAppData({ clickhouse }),
  }),
});
const tables = [
  "logs_raw",
  "traces_raw",
  "metrics_raw",
  "heartbeat_checkins",
  "trace_metrics_1m",
  "host_metrics_latest",
];
const seedTelemetry = async (appId: string) => {
  for (const query of [
    "INSERT INTO logs_raw (app_id, timestamp, expires_at) SELECT {appId:String}, now(), now() + INTERVAL 1 DAY",
    "INSERT INTO traces_raw (app_id, kind, name, start_time, expires_at) SELECT {appId:String}, 2, 'checkout', now(), now() + INTERVAL 1 DAY",
    "INSERT INTO metrics_raw (app_id, entity_kind, host_id, time, expires_at) SELECT {appId:String}, 'host', 'host-test', now(), now() + INTERVAL 1 DAY",
    "INSERT INTO heartbeat_checkins (app_id, checked_in_at) SELECT {appId:String}, now()",
  ])
    await clickhouse.command({ query, query_params: { appId } });
};
const rowsFor = async (table: string, appId: string) =>
  (
    await (
      await clickhouse.query({
        query: `SELECT app_id FROM ${table} WHERE app_id = {appId:String} LIMIT 1`,
        query_params: { appId },
        format: "JSONEachRow",
      })
    ).json()
  ).length;

test("requires the matching name and permissions for app and organization deletion", async () => {
  const current = await fixture();
  const removeOrg = createDeleteOrganization({
    db,
    logger,
    appService: appService(),
    stripe: null,
  });
  expect(
    (
      await removeOrg(
        { name: current.org.name },
        { organizationId: current.org.id, userId: current.adminId },
      )
    ).success,
  ).toBe(false);
  expect(
    (
      await removeOrg(
        { name: "wrong name" },
        { organizationId: current.org.id, userId: current.ownerId },
      )
    ).success,
  ).toBe(false);
  expect(
    (
      await removeOrg(
        { name: current.org.name },
        {
          organizationId: current.org.id,
          userId: current.ownerId,
          soleMemberOnly: true,
        },
      )
    ).success,
  ).toBe(false);
  const removeApp = appService().deleteApp;
  expect(
    (
      await removeApp(
        { id: current.currentApp.id, name: "wrong name" },
        { organizationId: current.org.id, userId: current.ownerId },
      )
    ).success,
  ).toBe(false);
  // An admin with selected access cannot delete an ungranted sibling app.
  await db
    .update(member)
    .set({ appAccessMode: "selected" })
    .where(eq(member.userId, current.adminId));
  expect(
    (
      await removeApp(current.currentApp, {
        organizationId: current.org.id,
        userId: current.adminId,
      })
    ).success,
  ).toBe(false);
  await db
    .update(member)
    .set({ role: "member", appAccessMode: "all" })
    .where(eq(member.userId, current.adminId));
  expect(
    (
      await removeApp(current.currentApp, {
        organizationId: current.org.id,
        userId: current.adminId,
      })
    ).success,
  ).toBe(false);
  const other = await fixture();
  expect(
    (
      await removeApp(current.currentApp, {
        organizationId: other.org.id,
        userId: other.ownerId,
      })
    ).success,
  ).toBe(false);
  expect(
    await db.query.app.findFirst({ where: eq(app.id, current.currentApp.id) }),
  ).toBeDefined();
});

test("deletes one app and its data while preserving sibling apps and other organizations", async () => {
  const current = await fixture();
  const sibling = await createApp(db, { organizationId: current.org.id });
  const other = await fixture();
  for (const id of [current.currentApp.id, sibling.id, other.currentApp.id])
    await seedTelemetry(id);
  expect(
    (
      await appService().deleteApp(current.currentApp, {
        organizationId: current.org.id,
        userId: current.adminId,
      })
    ).success,
  ).toBe(true);
  expect(
    await db.query.app.findFirst({ where: eq(app.id, current.currentApp.id) }),
  ).toBeUndefined();
  expect(
    await db.query.organization.findFirst({
      where: eq(organization.id, current.org.id),
    }),
  ).toBeDefined();
  for (const table of tables) {
    expect(await rowsFor(table, current.currentApp.id)).toBe(0);
    expect(await rowsFor(table, sibling.id)).toBe(1);
    expect(await rowsFor(table, other.currentApp.id)).toBe(1);
  }
});

test("organization deletion removes every app through the app deletion flow", async () => {
  const current = await fixture();
  const sibling = await createApp(db, { organizationId: current.org.id });
  const other = await fixture();
  for (const id of [current.currentApp.id, sibling.id, other.currentApp.id])
    await seedTelemetry(id);
  const remove = createDeleteOrganization({
    db,
    logger,
    appService: appService(),
    stripe: null,
  });
  expect(
    (
      await remove(
        { name: current.org.name },
        { organizationId: current.org.id, userId: current.ownerId },
      )
    ).success,
  ).toBe(true);
  expect(
    await db.query.organization.findFirst({
      where: eq(organization.id, current.org.id),
    }),
  ).toBeUndefined();
  expect(
    await db.query.member.findFirst({
      where: eq(member.organizationId, current.org.id),
    }),
  ).toBeUndefined();
  expect(
    await db.query.app.findFirst({
      where: eq(app.organizationId, current.org.id),
    }),
  ).toBeUndefined();
  for (const table of tables) {
    expect(await rowsFor(table, current.currentApp.id)).toBe(0);
    expect(await rowsFor(table, sibling.id)).toBe(0);
    expect(await rowsFor(table, other.currentApp.id)).toBe(1);
  }
});

test("a failed app data deletion blocks access and is resumed by the cleanup worker", async () => {
  const current = await fixture();
  await seedTelemetry(current.currentApp.id);
  let commands = 0;
  const unavailable = new Proxy(clickhouse, {
    get(target, property, receiver) {
      if (property === "command")
        return async (input: Parameters<typeof clickhouse.command>[0]) => {
          if (++commands === 2)
            throw new Error("ClickHouse temporarily unavailable");
          return target.command(input);
        };
      return Reflect.get(target, property, receiver);
    },
  });
  const failing = createDeleteApp({
    db,
    logger,
    deleteAppData: createDeleteAppData({ clickhouse: unavailable }),
  });
  expect(
    (
      await failing(current.currentApp, {
        organizationId: current.org.id,
        userId: current.ownerId,
      })
    ).success,
  ).toBe(false);
  expect(
    await db.query.app.findFirst({ where: eq(app.id, current.currentApp.id) }),
  ).toBeDefined();
  expect(await rowsFor("logs_raw", current.currentApp.id)).toBe(0);
  expect(
    await createCanAccessApp({ db })(
      { id: current.currentApp.id },
      { organizationId: current.org.id, userId: current.ownerId },
    ),
  ).toBe(false);
  const pending = await db.query.app.findFirst({
    where: eq(app.id, current.currentApp.id),
  });
  expect(pending?.deletionRequestedAt).toBeInstanceOf(Date);
  const removeOrg = createDeleteOrganization({
    db,
    logger,
    appService: appService(),
    stripe: null,
  });
  await createResumeDeletions({
    db,
    appService: appService(),
    deleteOrganization: removeOrg,
  })();
  expect(
    await db.query.app.findFirst({ where: eq(app.id, current.currentApp.id) }),
  ).toBeUndefined();
  for (const table of tables)
    expect(await rowsFor(table, current.currentApp.id)).toBe(0);
});

test("organization deletion retries billing failures and ignores late billing events after deletion", async () => {
  const current = await fixture();
  const customerId = `cus_${current.org.id}`;
  const subscriptionId = `sub_${current.org.id}`;
  await db
    .update(organization)
    .set({ stripeCustomerId: customerId })
    .where(eq(organization.id, current.org.id));
  await db.insert(subscription).values({
    id: genId("sub"),
    referenceId: current.org.id,
    plan: "pro",
    status: "active",
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
  });
  await seedTelemetry(current.currentApp.id);
  let status = "active";
  let customerDeleted = false;
  let unavailable = true;
  const stripe = {
    subscriptions: {
      retrieve: async () => ({ id: subscriptionId, status }),
      cancel: async () => {
        status = "canceled";
      },
    },
    customers: {
      del: async () => {
        if (unavailable) throw new Error("Provider unavailable");
        customerDeleted = true;
      },
    },
  } as unknown as Stripe;
  const remove = createDeleteOrganization({
    db,
    logger,
    appService: appService(),
    stripe,
  });
  expect(
    (
      await remove(
        { name: current.org.name },
        { organizationId: current.org.id, userId: current.ownerId },
      )
    ).success,
  ).toBe(false);
  expect(
    await db.query.organization.findFirst({
      where: eq(organization.id, current.org.id),
    }),
  ).toBeDefined();
  expect(
    await db.query.app.findFirst({ where: eq(app.id, current.currentApp.id) }),
  ).toBeDefined();
  expect(
    (
      await db.query.organization.findFirst({
        where: eq(organization.id, current.org.id),
      })
    )?.deletionRequestedAt,
  ).toBeInstanceOf(Date);
  expect(
    await createCanAccessApp({ db })(
      { id: current.currentApp.id },
      { organizationId: current.org.id, userId: current.ownerId },
    ),
  ).toBe(false);
  unavailable = false;
  await createResumeDeletions({
    db,
    appService: appService(),
    deleteOrganization: remove,
  })();
  expect(status).toBe("canceled");
  expect(customerDeleted).toBe(true);
  await createSyncStripeSubscriptionState({
    db,
    stripe,
    logger,
    config: { trialDays: 14 },
  })({
    organizationId: current.org.id,
    plan: "pro",
    stripeSubscription: {
      id: subscriptionId,
      customer: customerId,
      status: "canceled",
      items: { data: [] },
    } as never,
  });
  expect(
    await db.query.subscription.findFirst({
      where: eq(subscription.referenceId, current.org.id),
    }),
  ).toBeUndefined();
});

test("app deletion waits for a telemetry writer holding an app lock", async () => {
  const current = await fixture();
  const locked = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const writer = db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM app WHERE id = ${current.currentApp.id} FOR SHARE`,
    );
    locked.resolve();
    await release.promise;
  });
  await locked.promise;
  const deletion = appService().deleteApp(current.currentApp, {
    organizationId: current.org.id,
    userId: current.ownerId,
  });
  try {
    await vi.waitFor(
      async () => {
        const waiting = await db.execute(
          sql`SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%"app"%'`,
        );
        expect(waiting.rows.length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    expect(
      await db.query.app.findFirst({
        where: eq(app.id, current.currentApp.id),
      }),
    ).toBeDefined();
  } finally {
    release.resolve();
    await writer;
  }
  expect((await deletion).success).toBe(true);
});
