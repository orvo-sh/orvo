import { getDb, getDbClient } from "@repo/db";
import { alertRule } from "@repo/db/schema";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { ThresholdAlertWorker } from "$lib/server/workers/threshold-alert-worker";
import { IncidentService } from "$lib/server/services/incident";
import { createApp, createOrganization } from "../../helpers/app-fixtures";
import { createTestLogger } from "../../helpers/logger";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";

let container: Awaited<ReturnType<typeof startPostgresContainer>>;
let db: ReturnType<typeof getDb>;
beforeAll(async () => {
  container = await startPostgresContainer();
  db = getDb(container.getConnectionUri());
  await applyPostgresMigrations(db);
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(async () => {
  if (container) {
    await getDbClient(container.getConnectionUri()).end();
    await stopPostgresContainer(container);
  }
});

test("every due rule is evaluated on every minute's run", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-01T12:00:07.000Z"));
  const app = await createApp(db, {
    organizationId: (await createOrganization(db)).id,
  });
  await db.insert(alertRule).values(
    Array.from({ length: 60 }, (_, index) => ({
      id: `rule-${index}`,
      appId: app.id,
      name: `Rule ${index}`,
      metricName: "$request.error_rate",
      metricAggregation: "avg",
      comparator: "gt" as const,
      threshold: 5,
      windowMinutes: 1,
      nextEvaluationAt: new Date("2026-01-01T12:00:00.000Z"),
    })),
  );
  const logger = createTestLogger() as never;
  const query = vi.fn(async () => ({ json: async () => [] }));
  const worker = new ThresholdAlertWorker(
    logger,
    db,
    { query } as never,
    new IncidentService(db, logger),
    { appBaseUrl: "https://app.orvo.sh" },
  );
  const evaluatedAt = async (time: string) =>
    (await db.query.alertRule.findMany()).filter(
      (rule) => rule.lastEvaluatedAt?.toISOString() === time,
    ).length;

  await worker.execute();
  expect(await evaluatedAt("2026-01-01T12:00:07.000Z")).toBe(60);

  // A second run in the same minute has nothing to do.
  vi.setSystemTime(new Date("2026-01-01T12:00:40.000Z"));
  await worker.execute();
  expect(await evaluatedAt("2026-01-01T12:00:40.000Z")).toBe(0);

  // The next run comes less than 60 seconds after the last evaluation.
  vi.setSystemTime(new Date("2026-01-01T12:01:02.000Z"));
  await worker.execute();
  expect(await evaluatedAt("2026-01-01T12:01:02.000Z")).toBe(60);
});
