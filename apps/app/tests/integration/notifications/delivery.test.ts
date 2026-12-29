import { getDb, getDbClient, eq } from "@repo/db";
import {
  notificationDelivery,
  notificationDestination,
  organization,
} from "@repo/db/schema";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createProcessDueDeliveries } from "$lib/server/services/notification-delivery/methods/process-due-deliveries";
import { createOrganization, createApp } from "../../helpers/app-fixtures";
import { createTestLogger } from "../../helpers/logger";
import {
  startPostgresContainer,
  applyPostgresMigrations,
  stopPostgresContainer,
} from "../../helpers/postgres";

let container: Awaited<ReturnType<typeof startPostgresContainer>>;
let db: ReturnType<typeof getDb>;
beforeAll(async () => {
  container = await startPostgresContainer();
  db = getDb(container.getConnectionUri());
  await applyPostgresMigrations(db);
});
beforeEach(async () => {
  await db.delete(organization);
});

afterAll(async () => {
  if (container) {
    await getDbClient(container.getConnectionUri()).end();
    await stopPostgresContainer(container);
  }
});

test("overlapping workers claim once and expired claims recover through retry and terminal failure", async () => {
  const org = await createOrganization(db);
  const app = await createApp(db, { organizationId: org.id });
  await db
    .insert(notificationDestination)
    .values({ id: "dest", appId: app.id, name: "Receiver", kind: "webhook" });
  await db.insert(notificationDelivery).values({
    id: "delivery",
    appId: app.id,
    destinationId: "dest",
    sourceKind: "alert",
    sourceId: "source",
    eventType: "alert.opened",
    payload: {},
  });
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let sends = 0;
  const process = createProcessDueDeliveries({
    db,
    logger: createTestLogger() as never,
    sendToDestination: async () => {
      sends++;
      entered.resolve();
      await release.promise;
      return { success: true, httpStatus: 204, errorMessage: null };
    },
  });
  const first = process(1);
  await entered.promise;
  try {
    expect(await process(1)).toEqual({ processed: 0 });
    expect(sends).toBe(1);
  } finally {
    release.resolve();
  }
  await first;
  expect(await db.query.notificationDelivery.findFirst()).toMatchObject({
    status: "succeeded",
    attemptNumber: 1,
    leaseToken: null,
  });
  await db.update(notificationDelivery).set({
    status: "pending",
    attemptNumber: 0,
    leaseToken: "crashed",
    leaseExpiresAt: new Date(Date.now() - 1000),
    nextAttemptAt: new Date(Date.now() - 1000),
  });
  const retry = createProcessDueDeliveries({
    db,
    logger: createTestLogger() as never,
    sendToDestination: async () => ({
      success: false,
      httpStatus: 503,
      errorMessage: "Unavailable",
    }),
  });
  expect(await retry(1)).toEqual({ processed: 1 });
  const pending = await db.query.notificationDelivery.findFirst();
  expect(pending).toMatchObject({
    status: "pending",
    attemptNumber: 1,
    leaseToken: null,
  });
  expect(pending!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
  await db
    .update(notificationDelivery)
    .set({ attemptNumber: 3, nextAttemptAt: new Date(Date.now() - 1000) })
    .where(eq(notificationDelivery.id, "delivery"));
  await retry(1);
  expect(await db.query.notificationDelivery.findFirst()).toMatchObject({
    status: "failed",
    attemptNumber: 4,
    leaseToken: null,
  });
});
