import { createProcessDueDeliveries } from "$lib/server/services/notification-delivery/methods/process-due-deliveries";
import { getDb, getDbClient } from "@repo/db";
import { notificationDelivery, notificationDestination } from "@repo/db/schema";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createApp, createOrganization } from "../../helpers/app-fixtures";
import { createTestLogger } from "../../helpers/logger";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";

let postgres: Awaited<ReturnType<typeof startPostgresContainer>>;
let db: ReturnType<typeof getDb>;

beforeAll(async () => {
  postgres = await startPostgresContainer();
  db = getDb(postgres.getConnectionUri());
  await applyPostgresMigrations(db);
});
afterAll(async () => {
  if (postgres) {
    await getDbClient(postgres.getConnectionUri()).end();
    await stopPostgresContainer(postgres);
  }
});

test("overlapping delivery runs send each notification once", async () => {
  const app = await createApp(db, {
    organizationId: (await createOrganization(db)).id,
  });
  await db.insert(notificationDestination).values({
    id: "claim-destination",
    appId: app.id,
    kind: "email",
    name: "On-call",
    emailRecipients: ["oncall@example.com"],
  });
  await db.insert(notificationDelivery).values({
    id: "claim-delivery",
    appId: app.id,
    destinationId: "claim-destination",
    sourceKind: "heartbeat",
    sourceId: "claim-monitor",
    eventType: "heartbeat.missed",
    payload: {},
    nextAttemptAt: new Date(Date.now() - 1000),
  });
  // A slow send leaves room for a second run, as on another replica or the next cron tick.
  const sendToDestination = vi.fn(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { success: true, httpStatus: 200, errorMessage: null };
  });
  const processDueDeliveries = createProcessDueDeliveries({
    db,
    logger: createTestLogger() as never,
    sendToDestination,
  });

  await Promise.all([processDueDeliveries(), processDueDeliveries()]);

  expect(sendToDestination).toHaveBeenCalledTimes(1);
  expect(
    await db.query.notificationDelivery.findFirst({
      where: (delivery, { eq }) => eq(delivery.id, "claim-delivery"),
    }),
  ).toMatchObject({ status: "succeeded", attemptNumber: 1 });
});

test("one run delivers everything that is due", async () => {
  const app = await createApp(db, {
    organizationId: (await createOrganization(db)).id,
  });
  await db.insert(notificationDestination).values({
    id: "burst-destination",
    appId: app.id,
    kind: "email",
    name: "On-call",
    emailRecipients: ["oncall@example.com"],
  });
  await db.insert(notificationDelivery).values(
    Array.from({ length: 120 }, (_, index) => ({
      id: `burst-${index}`,
      appId: app.id,
      destinationId: "burst-destination",
      sourceKind: "alert" as const,
      sourceId: "rule",
      eventType: "alert.opened" as const,
      payload: {},
      nextAttemptAt: new Date(Date.now() - 1000),
    })),
  );
  const delivered: string[] = [];
  const processDueDeliveries = createProcessDueDeliveries({
    db,
    logger: createTestLogger() as never,
    sendToDestination: async (_destination, _payload, _eventType, id) => {
      delivered.push(id);
      return { success: true, httpStatus: 200, errorMessage: null };
    },
  });

  expect(await processDueDeliveries()).toEqual({ processed: 120 });
  expect(new Set(delivered).size).toBe(120);
});
