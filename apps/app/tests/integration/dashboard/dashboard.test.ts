import { eq } from "drizzle-orm";
import { createDiscardDashboardDraft } from "$lib/server/services/dashboard/methods/discard-dashboard-draft";
import { createTouchDashboardDraft } from "$lib/server/services/dashboard/methods/touch-dashboard-draft";
import { DashboardDraftCleanupWorker } from "$lib/server/workers/dashboard-draft-cleanup-worker";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { getDb, getDbClient, type DB } from "@repo/db";
import { dashboard, user } from "@repo/db/schema";
import { createOrganization, createApp } from "../../helpers/app-fixtures";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";
import { createTestLogger } from "../../helpers/logger";
import { createGetDashboards } from "$lib/server/services/dashboard/methods/get-dashboards";
import { createGetDashboard } from "$lib/server/services/dashboard/methods/get-dashboard";
import { createCreateDashboard } from "$lib/server/services/dashboard/methods/create-dashboard";
import { createUpdateDashboard } from "$lib/server/services/dashboard/methods/update-dashboard";
import { createDeleteDashboard } from "$lib/server/services/dashboard/methods/delete-dashboard";
import { createPinDashboard } from "$lib/server/services/dashboard/methods/pin-dashboard";
import type { DashboardPanel } from "$lib/dashboards/schema";

describe("saved dashboards", () => {
  let container: Awaited<ReturnType<typeof startPostgresContainer>>;
  let db: DB;
  let context: { appId: string; userId: string };
  let otherAppId: string;
  const logger = createTestLogger() as never;
  const sample: DashboardPanel = {
    id: "panel_a",
    title: "Latency",
    visualization: "time_series",
    x: 0,
    y: 3,
    w: 12,
    h: 6,
    source: "traces",
    measure: "duration",
    aggregation: "p95",
    metricName: "",
    service: "api",
    environment: "production",
    groupBy: "service",
    unit: "ms",
    text: "",
  };
  beforeAll(async () => {
    container = await startPostgresContainer();
    db = getDb(container.getConnectionUri());
    await applyPostgresMigrations(db);
    await db.insert(user).values([
      {
        id: "dash_user_a",
        name: "A",
        email: "dash-a@example.com",
        emailVerified: true,
      },
      {
        id: "dash_user_b",
        name: "B",
        email: "dash-b@example.com",
        emailVerified: true,
      },
    ]);
    const organization = await createOrganization(db);
    const app = await createApp(db, { organizationId: organization.id });
    const other = await createApp(db, { organizationId: organization.id });
    context = { appId: app.id, userId: "dash_user_a" };
    otherAppId = other.id;
  });
  afterAll(async () => {
    if (container) {
      await getDbClient(container.getConnectionUri()).end();
      await stopPostgresContainer(container);
    }
  });
  test("persists donut panels and gauge bounds while rejecting invalid ranges", async () => {
    const deps = { db, logger };
    const panels = [
      {
        ...sample,
        id: "donut",
        visualization: "donut" as const,
        measure: "count" as const,
        groupBy: "service" as const,
        y: 0,
      },
      {
        ...sample,
        id: "gauge",
        visualization: "gauge" as const,
        gaugeMin: -50,
        gaugeMax: 200,
        y: 6,
      },
    ];
    const created = await createCreateDashboard(deps)(
      { name: "Radial charts", panels },
      context,
    );
    if (!created.success) throw new Error("Create failed");
    expect(
      await createGetDashboard(deps)({ id: created.data.id }, context),
    ).toMatchObject({
      success: true,
      data: { dashboard: { panels } },
    });
    expect(
      (
        await createUpdateDashboard(deps)(
          {
            id: created.data.id,
            revision: 1,
            name: "Radial charts",
            panels: [{ ...panels[1], gaugeMin: 100, gaugeMax: 100 }],
          },
          context,
        )
      ).success,
    ).toBe(false);
    await createDeleteDashboard(deps)({ id: created.data.id }, context);
  });
  test("creates multiple dashboards, saves layouts, pins per user, protects revisions, and removes from navigation", async () => {
    const deps = { db, logger };
    const create = createCreateDashboard(deps),
      get = createGetDashboard(deps),
      list = createGetDashboards(deps),
      update = createUpdateDashboard(deps),
      pin = createPinDashboard(deps),
      remove = createDeleteDashboard(deps);
    const first = await create(
      { name: "Production health", panels: [] },
      context,
    );
    const second = await create(
      { name: "API performance", panels: [sample] },
      context,
    );
    expect(first.success && second.success).toBe(true);
    if (!first.success || !second.success) throw new Error("Create failed");
    const id = second.data.id;
    expect(await list(context)).toMatchObject({
      success: true,
      data: {
        dashboards: expect.arrayContaining([
          expect.objectContaining({
            id,
            panelCount: 1,
            pinned: false,
          }),
        ]),
      },
    });
    expect(await get({ id }, context)).toMatchObject({
      success: true,
      data: {
        dashboard: {
          name: "API performance",
          panels: [sample],
          revision: 1,
        },
      },
    });
    expect((await get({ id }, { appId: otherAppId })).success).toBe(false);
    expect(
      (
        await update(
          { id, name: "Wrong app", panels: [], revision: 1 },
          { appId: otherAppId },
        )
      ).success,
    ).toBe(false);
    expect(
      (await pin({ id, pinned: true }, { ...context, appId: otherAppId }))
        .success,
    ).toBe(false);
    expect((await remove({ id }, { appId: otherAppId })).success).toBe(false);
    expect((await pin({ id, pinned: true }, context)).success).toBe(true);
    expect(await list(context)).toMatchObject({
      data: {
        dashboards: expect.arrayContaining([
          expect.objectContaining({ id, pinned: true }),
        ]),
      },
    });
    expect(await list({ ...context, userId: "dash_user_b" })).toMatchObject({
      data: {
        dashboards: expect.arrayContaining([
          expect.objectContaining({ id, pinned: false }),
        ]),
      },
    });
    expect(
      (
        await update(
          {
            id,
            name: "API health",
            panels: [{ ...sample, x: 12, y: 0 }],
            revision: 1,
            timeRange: "last_4_hours",
          },
          context,
        )
      ).success,
    ).toBe(true);
    expect(
      (
        await update(
          { id, name: "Stale tab", panels: [], revision: 1 },
          context,
        )
      ).success,
    ).toBe(false);
    expect(await get({ id }, context)).toMatchObject({
      data: {
        dashboard: {
          name: "API health",
          panels: [{ ...sample, x: 12, y: 0 }],
          revision: 2,
          timeRange: "last_4_hours",
        },
      },
    });
    expect((await remove({ id }, context)).success).toBe(true);
    expect((await get({ id }, context)).success).toBe(false);
    const remaining = await list(context);
    expect(
      remaining.success && remaining.data.dashboards.map((d) => d.id),
    ).toEqual([first.data.id]);
  });

  test("draft dashboards stay hidden until saved and discard cannot delete a dashboard saved in another tab", async () => {
    const organization = await createOrganization(db);
    const draftApp = await createApp(db, { organizationId: organization.id });
    const draftContext = { ...context, appId: draftApp.id };
    const deps = { db, logger };
    const create = createCreateDashboard(deps);
    const list = createGetDashboards(deps);
    const get = createGetDashboard(deps);
    const discard = createDiscardDashboardDraft(deps);
    const created = await create(
      { name: "Untitled dashboard", panels: [], isDraft: true },
      draftContext,
    );
    if (!created.success) throw new Error(created.error);
    const id = created.data.id;
    expect(await list(draftContext)).toMatchObject({
      data: { dashboards: [] },
    });
    expect(await get({ id }, draftContext)).toMatchObject({
      data: { dashboard: { isDraft: true } },
    });
    expect(
      (await createPinDashboard(deps)({ id, pinned: true }, draftContext))
        .success,
    ).toBe(false);
    await discard({ id }, { ...draftContext, userId: "dash_user_b" });
    expect((await get({ id }, draftContext)).success).toBe(true);
    await discard({ id }, { ...draftContext, appId: otherAppId });
    expect((await get({ id }, draftContext)).success).toBe(true);
    // Saving unchanged defaults still publishes a new draft.
    expect(
      (
        await createUpdateDashboard(deps)(
          { id, revision: 1, name: "Untitled dashboard", panels: [] },
          draftContext,
        )
      ).success,
    ).toBe(true);
    await discard({ id }, draftContext);
    expect(await get({ id }, draftContext)).toMatchObject({
      data: { dashboard: { isDraft: false, revision: 2 } },
    });
    expect(await list(draftContext)).toMatchObject({
      data: { dashboards: [expect.objectContaining({ id })] },
    });
    const abandoned = await create(
      { name: "From a template", panels: [sample], isDraft: true },
      draftContext,
    );
    if (!abandoned.success) throw new Error(abandoned.error);
    await discard({ id: abandoned.data.id }, draftContext);
    expect((await get({ id: abandoned.data.id }, draftContext)).success).toBe(
      false,
    );
    // Cleanup removes stale drafts, while activity keeps an open draft alive.
    const stale = await create(
      { name: "Stale", panels: [], isDraft: true },
      draftContext,
    );
    const active = await create(
      { name: "Active", panels: [], isDraft: true },
      draftContext,
    );
    if (!stale.success || !active.success) throw new Error("Create failed");
    for (const draftId of [stale.data.id, active.data.id, id]) {
      await db
        .update(dashboard)
        .set({ updatedAt: new Date(Date.now() - 48 * 60 * 60 * 1000) })
        .where(eq(dashboard.id, draftId));
    }
    await createTouchDashboardDraft(deps)({ id: active.data.id }, draftContext);
    await new DashboardDraftCleanupWorker(logger, db).execute();
    expect((await get({ id: stale.data.id }, draftContext)).success).toBe(
      false,
    );
    expect((await get({ id: active.data.id }, draftContext)).success).toBe(
      true,
    );
    expect((await get({ id }, draftContext)).success).toBe(true);
  });

  test("publishing concurrent drafts cannot exceed ten saved dashboards", async () => {
    const organization = await createOrganization(db);
    const draftApp = await createApp(db, { organizationId: organization.id });
    const draftContext = { ...context, appId: draftApp.id };
    const deps = { db, logger };
    const create = createCreateDashboard(deps);
    const drafts = await Promise.all(
      [0, 1].map(() =>
        create({ name: "Draft", panels: [], isDraft: true }, draftContext),
      ),
    );
    for (let index = 0; index < 9; index++) {
      expect(
        (await create({ name: `Saved ${index}`, panels: [] }, draftContext))
          .success,
      ).toBe(true);
    }
    const published = await Promise.all(
      drafts.map((draft) => {
        if (!draft.success) throw new Error(draft.error);
        return createUpdateDashboard(deps)(
          { id: draft.data.id, revision: 1, name: "Published", panels: [] },
          draftContext,
        );
      }),
    );
    expect(published.filter((result) => result.success)).toHaveLength(1);
    expect(published.filter((result) => !result.success)).toHaveLength(1);
    const listed = await createGetDashboards(deps)(draftContext);
    expect(listed.success && listed.data.dashboards.length).toBe(10);
  });

  test("pins are capped at five per user and app, including concurrent requests", async () => {
    const organization = await createOrganization(db);
    const pinApp = await createApp(db, { organizationId: organization.id });
    const pinContext = { ...context, appId: pinApp.id };
    const deps = { db, logger };
    const ids: string[] = [];
    for (let index = 0; index < 8; index++) {
      const result = await createCreateDashboard(deps)(
        { name: `Pinned ${index}`, panels: [] },
        pinContext,
      );
      if (!result.success) throw new Error(result.error);
      ids.push(result.data.id);
    }
    const pin = createPinDashboard(deps);
    for (const id of ids.slice(0, 4))
      expect((await pin({ id, pinned: true }, pinContext)).success).toBe(true);
    const attempts = await Promise.all(
      ids.slice(4).map((id) => pin({ id, pinned: true }, pinContext)),
    );
    expect(attempts.filter((result) => result.success)).toHaveLength(1);
    expect(attempts.filter((result) => !result.success)).toHaveLength(3);
    expect((await pin({ id: ids[0], pinned: true }, pinContext)).success).toBe(
      true,
    );
    const result = await createGetDashboards(deps)(pinContext);
    if (!result.success) throw new Error(result.error);
    expect(result.data.dashboards.filter((item) => item.pinned)).toHaveLength(
      5,
    );
    expect(
      result.data.dashboards.slice(0, 5).every((item) => item.pinned),
    ).toBe(true);
    for (const pinned of [true, false]) {
      const names = result.data.dashboards
        .filter((item) => item.pinned === pinned)
        .map((item) => item.name);
      expect(names).toEqual(
        [...names].sort((left, right) => left.localeCompare(right)),
      );
    }
    const unpinned = result.data.dashboards.find((item) => !item.pinned)!;
    expect(
      await pin({ id: unpinned.id, pinned: true }, pinContext),
    ).toMatchObject({
      success: false,
      error: "You can pin up to 5 dashboards per app.",
    });
    expect(
      (
        await pin(
          { id: unpinned.id, pinned: true },
          { ...pinContext, userId: "dash_user_b" },
        )
      ).success,
    ).toBe(true);
    expect((await pin({ id: ids[0], pinned: false }, pinContext)).success).toBe(
      true,
    );
    expect(
      (await pin({ id: unpinned.id, pinned: true }, pinContext)).success,
    ).toBe(true);
    await createDeleteDashboard(deps)({ id: ids[1] }, pinContext);
    const another = result.data.dashboards.find(
      (item) => !item.pinned && item.id !== unpinned.id,
    )!;
    expect(
      (await pin({ id: another.id, pinned: true }, pinContext)).success,
    ).toBe(true);
  });
});
