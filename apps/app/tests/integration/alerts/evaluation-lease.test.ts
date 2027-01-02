import { getDb, getDbClient, eq } from "@repo/db";
import { alertRule, incident, organization } from "@repo/db/schema";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { ThresholdAlertWorker } from "$lib/server/workers/threshold-alert-worker";
import { IncidentService } from "$lib/server/services/incident";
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

test("a stale evaluation cannot write incidents or release its replacement's lease", async () => {
  const org = await createOrganization(db);
  const app = await createApp(db, { organizationId: org.id });
  await db.insert(alertRule).values({
    id: "rule",
    appId: app.id,
    name: "Errors",
    metricName: "$request.error_rate",
    metricAggregation: "avg",
    comparator: "gt",
    threshold: 5,
    windowMinutes: 5,
    nextEvaluationAt: new Date(Date.now() - 1000),
  });
  const logger = createTestLogger() as never;
  const incidents = new IncidentService(db, logger);
  const firstEntered = Promise.withResolvers<void>();
  const secondEntered = Promise.withResolvers<void>();
  const firstRelease = Promise.withResolvers<void>();
  const secondRelease = Promise.withResolvers<void>();
  const worker = (entered: typeof firstEntered, release: typeof firstRelease) =>
    new ThresholdAlertWorker(
      logger,
      db,
      {
        query: async () => {
          entered.resolve();
          await release.promise;
          return {
            json: async () => [
              { bucket_index: 0, group_key: "all", value: 99, points: 1 },
            ],
          };
        },
      } as never,
      incidents,
      { appBaseUrl: "https://app.orvo.sh", concurrency: 1 },
    );
  const first = worker(firstEntered, firstRelease).execute();
  await firstEntered.promise;
  await db
    .update(alertRule)
    .set({ evaluationLeaseExpiresAt: new Date(Date.now() - 1000) })
    .where(eq(alertRule.id, "rule"));
  const second = worker(secondEntered, secondRelease).execute();
  await secondEntered.promise;
  const replacement = await db.query.alertRule.findFirst();
  try {
    firstRelease.resolve();
    await first;
    expect(await db.select().from(incident)).toHaveLength(0);
    expect((await db.query.alertRule.findFirst())?.evaluationLeaseToken).toBe(
      replacement!.evaluationLeaseToken,
    );
  } finally {
    firstRelease.resolve();
    secondRelease.resolve();
  }
  await second;
  expect(await db.select().from(incident)).toMatchObject([{ status: "open" }]);
  expect(
    (await db.query.alertRule.findFirst())?.evaluationLeaseToken,
  ).toBeNull();
});
