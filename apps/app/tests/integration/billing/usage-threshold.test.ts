import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { BillingService } from "$lib/server/services/billing";
import { UsageThresholdWorker } from "$lib/server/workers/usage-threshold-worker";
import { getDb, getDbClient } from "@repo/db";
import { member, organizationUsage, user } from "@repo/db/schema";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createOrganization } from "../../helpers/app-fixtures";
import { createTestLogger } from "../../helpers/logger";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";

let container: Awaited<ReturnType<typeof startPostgresContainer>>;
let db: ReturnType<typeof getDb>;
let boss: PgBoss;
beforeAll(async () => {
  container = await startPostgresContainer();
  db = getDb(container.getConnectionUri());
  await applyPostgresMigrations(db);
  boss = new PgBoss({ connectionString: container.getConnectionUri() });
  await boss.start();
});
afterAll(async () => {
  await boss?.stop({ graceful: false });
  if (container) {
    await getDbClient(container.getConnectionUri()).end();
    await stopPostgresContainer(container);
  }
});

test("a threshold job queued by ingest emails the organization's verified owners", async () => {
  const organization = await createOrganization(db, { name: "Shop & Co" });
  await db.insert(user).values([
    { id: "owner", name: "Owner", email: "owner@x.co", emailVerified: true },
    { id: "member", name: "Member", email: "member@x.co", emailVerified: true },
  ]);
  await db.insert(member).values([
    {
      id: "m1",
      organizationId: organization.id,
      userId: "owner",
      role: "owner",
      createdAt: new Date(),
    },
    {
      id: "m2",
      organizationId: organization.id,
      userId: "member",
      role: "member",
      createdAt: new Date(),
    },
  ]);
  await db.insert(organizationUsage).values({
    id: "usage",
    organizationId: organization.id,
    logsRetentionDays: 30,
    tracesRetentionDays: 30,
    metricsRetentionDays: 30,
    currentPeriodStart: new Date("2026-01-01T00:00:00Z"),
    currentPeriodEnd: new Date("2026-02-01T00:00:00Z"),
    ingestLimitBytes: 100 * 1024 ** 3,
    logsIngestedBytes: 86 * 1024 ** 3,
    notified85At: new Date(),
  });
  const sendEmail = vi.fn(async () => "email");
  const logger = createTestLogger() as never;
  const billingService = new BillingService(
    db,
    logger,
    { sendEmail } as never,
    {} as never,
    { appBaseUrl: "https://app.orvo.sh" } as never,
  );
  await new UsageThresholdWorker(logger, billingService).register(boss);

  // Run the statement ingest runs, so a queue name or schema mismatch fails here.
  const queries = await readFile(
    fileURLToPath(
      new URL(
        "../../../../ingest/internal/infra/postgres/queries/billing.sql",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  const trigger = await readFile(
    fileURLToPath(
      new URL(
        "../../../../ingest/internal/domain/services/billingservice/triggerusagethresholdnotification.go",
        import.meta.url,
      ),
    ),
    "utf8",
  );
  const insert = queries.split("-- name: InsertPgBossJob :one")[1]!;
  const queue = trigger.match(
    /usageThresholdNotificationsQueue = "([^"]+)"/,
  )![1];
  const enqueue = async (threshold: number) =>
    getDbClient(container.getConnectionUri()).query(insert, [
      queue,
      JSON.stringify({ organizationId: organization.id, threshold }),
    ]);

  // The 70% marker is empty, as after a period reset, so that job is out of date.
  expect((await enqueue(70)).rowCount).toBe(1);
  expect((await enqueue(85)).rowCount).toBe(1);

  await vi.waitFor(() => expect(sendEmail).toHaveBeenCalled(), 30_000);
  expect(sendEmail).toHaveBeenCalledTimes(1);
  expect(sendEmail).toHaveBeenCalledWith(
    expect.objectContaining({
      to: "owner@x.co",
      template: "billing-usage-threshold",
      props: expect.objectContaining({
        organizationName: "Shop &amp; Co",
        threshold: "85",
        used: "86.00 GB",
        included: "100.00 GB",
      }),
    }),
  );
});
