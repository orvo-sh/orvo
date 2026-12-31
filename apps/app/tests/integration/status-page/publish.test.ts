import { getDb, getDbClient } from "@repo/db";
import { statusPage, user } from "@repo/db/schema";
import { Storage } from "@repo/storage";
import { statusKeys, statusPageSnapshotSchema } from "@repo/uptime-core";
import { genId } from "@repo/utils";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { StatusPageService } from "$lib/server/services/status-page";
import { createApp, createOrganization } from "../../helpers/app-fixtures";
import { createTestLogger } from "../../helpers/logger";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";

let postgres: Awaited<ReturnType<typeof startPostgresContainer>>;
let db: ReturnType<typeof getDb>;
const userId = genId("usr");

beforeAll(async () => {
  postgres = await startPostgresContainer();
  db = getDb(postgres.getConnectionUri());
  await applyPostgresMigrations(db);
  await db
    .insert(user)
    .values({ id: userId, name: "Publisher", email: `${userId}@example.test` });
});
afterAll(async () => {
  if (postgres) {
    await getDbClient(postgres.getConnectionUri()).end();
    await stopPostgresContainer(postgres);
  }
});

const fixture = async () => {
  const org = await createOrganization(db);
  const app = await createApp(db, { organizationId: org.id });
  const id = genId("stp");
  const slug = `publish-${id}`;
  await db
    .insert(statusPage)
    .values({ id, slug, appId: app.id, title: "Service status" });
  const documents = new Map<string, unknown>();
  const storage = new Storage({
    bucket: "status",
    endpoint: "https://storage.example.test",
    region: "auto",
    accessKeyId: "test",
    secretAccessKey: "test",
  });
  const write = vi
    .spyOn(storage, "putJson")
    .mockImplementation(async (key, value) => {
      documents.set(key, value);
    });
  vi.spyOn(storage, "delete").mockImplementation(async (key) => {
    documents.delete(key);
  });
  const logger = createTestLogger();
  logger.error = vi.fn();
  const service = new StatusPageService(
    db,
    {} as never,
    logger as never,
    storage,
    {
      domain: "orvo.page",
      baseUrl: null,
      cnameTarget: null,
      cloudflare: null,
    },
  );
  return {
    id,
    slug,
    context: { appId: app.id, userId },
    documents,
    write,
    service,
  };
};

test("Publish returns only after the selected page has a valid public snapshot and route", async () => {
  const f = await fixture();
  const otherId = genId("stp");
  await db.insert(statusPage).values({
    id: otherId,
    slug: `other-${otherId}`,
    appId: f.context.appId,
    title: "Other",
    visibility: "public",
  });
  expect(
    await f.service.setStatusPageVisibility(
      { id: f.id, visibility: "public" },
      f.context,
    ),
  ).toEqual({ success: true, data: { visibility: "public", synced: true } });
  expect(
    statusPageSnapshotSchema.parse(f.documents.get(statusKeys.snapshot(f.id)))
      .page.title,
  ).toBe("Service status");
  expect(f.documents.get(statusKeys.slug(f.slug))).toEqual({
    state: "active",
    pageId: f.id,
  });
  expect(f.documents.has(statusKeys.snapshot(otherId))).toBe(false);
  const saved = await db.query.statusPage.findFirst({
    where: eq(statusPage.id, f.id),
  });
  expect(saved!.publishedRevision).toBe(saved!.revision);
  expect(saved!.publishedAt).toBeInstanceOf(Date);
  expect(
    await f.service.setStatusPageVisibility(
      { id: f.id, visibility: "draft" },
      f.context,
    ),
  ).toEqual({ success: true, data: { visibility: "draft", synced: true } });
  expect(f.documents.get(statusKeys.slug(f.slug))).toMatchObject({
    state: "removed",
  });
  expect(f.documents.has(statusKeys.snapshot(f.id))).toBe(false);
});

test("a failed immediate write stays pending and the background publisher retries it", async () => {
  const f = await fixture();
  f.write.mockRejectedValueOnce(new Error("Storage unavailable"));
  expect(
    await f.service.setStatusPageVisibility(
      { id: f.id, visibility: "public" },
      f.context,
    ),
  ).toEqual({ success: true, data: { visibility: "public", synced: false } });
  const saved = await db.query.statusPage.findFirst({
    where: eq(statusPage.id, f.id),
  });
  expect(saved!.publishedRevision).toBeLessThan(saved!.revision);
  expect(f.documents.has(statusKeys.slug(f.slug))).toBe(false);
  await f.service.publishStatusPages();
  expect(f.documents.get(statusKeys.slug(f.slug))).toEqual({
    state: "active",
    pageId: f.id,
  });
});

test("another app cannot publish the page", async () => {
  const f = await fixture();
  const org = await createOrganization(db);
  const other = await createApp(db, { organizationId: org.id });
  const result = await f.service.setStatusPageVisibility(
    { id: f.id, visibility: "public" },
    { appId: other.id, userId },
  );
  expect(result.success).toBe(false);
  expect(f.documents.size).toBe(0);
  const saved = await db.query.statusPage.findFirst({
    where: eq(statusPage.id, f.id),
  });
  expect(saved!.visibility).toBe("draft");
});

test("a publisher waiting on a concurrent edit writes the latest committed page", async () => {
  const f = await fixture();
  await db
    .update(statusPage)
    .set({ visibility: "public" })
    .where(eq(statusPage.id, f.id));
  const ready = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const editing = db.transaction(async (tx) => {
    await tx
      .update(statusPage)
      .set({
        title: "Latest committed title",
        revision: sql`${statusPage.revision} + 1`,
      })
      .where(eq(statusPage.id, f.id));
    ready.resolve();
    await release.promise;
  });
  await ready.promise;
  const publishing = f.service.publishStatusPages();
  try {
    let waiting = false;
    const deadline = Date.now() + 10_000;
    while (!waiting && Date.now() < deadline) {
      const result = await db.execute(
        sql`select 1 from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and wait_event_type = 'Lock' and query like '%status_page%'`,
      );
      waiting = result.rows.length > 0;
    }
    expect(waiting).toBe(true);
  } finally {
    release.resolve();
    await editing;
    await publishing;
  }
  expect(
    statusPageSnapshotSchema.parse(f.documents.get(statusKeys.snapshot(f.id)))
      .page.title,
  ).toBe("Latest committed title");
});
