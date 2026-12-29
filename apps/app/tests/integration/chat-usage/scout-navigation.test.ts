import { resolveLogStateFromSearchParams } from "../../../src/routes/(dashboard)/a/[app_id]/logs/state";
import { DashboardService } from "$lib/server/services/dashboard";
import type { TracesService } from "$lib/server/services/traces";
import { ChatUsageService } from "$lib/server/services/chat-usage";
import { ScoutNavigationService } from "$lib/server/services/scout-navigation";
import { eq, type DB } from "@repo/db";
import {
  dashboard,
  organizationUsage,
  scoutNavigation,
  user,
} from "@repo/db/schema";
import { genId, ok } from "@repo/utils";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  applyPostgresMigrations,
  createApp,
  createOrganization,
  createTestLogger,
  getTestDb,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers";

let container: Awaited<ReturnType<typeof startPostgresContainer>>;
let db: DB;

beforeAll(async () => {
  container = await startPostgresContainer();
  db = getTestDb(container.getConnectionUri());
  await applyPostgresMigrations(db);
});

afterAll(async () => {
  if (container) await stopPostgresContainer(container);
});

const seedApp = async () => {
  const org = await createOrganization(db);
  const app = await createApp(db, { organizationId: org.id });
  const userId = genId("usr");
  await db.insert(user).values({
    id: userId,
    name: "Scout User",
    email: `${userId}@example.com`,
  });
  await db.insert(organizationUsage).values({
    id: genId("orgu"),
    organizationId: org.id,
    logsRetentionDays: 30,
    tracesRetentionDays: 30,
    metricsRetentionDays: 30,
    currentPeriodStart: new Date(Date.now() - 86_400_000),
    currentPeriodEnd: new Date(Date.now() + 86_400_000),
    ingestLimitBytes: 1_000_000,
    chatCreditsIncluded: 100,
  });

  const logger = createTestLogger() as never;
  const usage = new ChatUsageService({ db, logger });
  return {
    context: { organizationId: org.id, appId: app.id, userId },
    logger,
    usage,
  };
};

const output = (data: Record<string, unknown>) => ({
  content: [
    {
      type: "text" as const,
      text: JSON.stringify({
        destination: null,
        selection: "page",
        name: null,
        period: "none",
        start: null,
        end: null,
        filters: [],
        sort: "default",
        clarification: null,
        ...data,
      }),
    },
  ],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage: {
    inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 50, text: 50, reasoning: 0 },
  },
  warnings: [],
});

test("Scout opens filtered Logs and bills a retried receipt only once", async () => {
  const { context, logger, usage } = await seedApp();
  const filter = { attribute: "service", operator: "eq", value: "checkout" };
  const model = new MockLanguageModelV4({
    doGenerate: output({
      destination: "logs",
      period: "last_week",
      filters: [filter],
      sort: "newest",
    }),
  });
  const scout = new ScoutNavigationService({ db, logger, model, usage });
  const result = await scout.resolveNavigation(
    { text: "Find checkout logs from last week", timeZone: "Africa/Harare" },
    context,
  );
  if (!result.success || result.data.kind !== "destination")
    throw new Error("Expected a single Logs destination");
  expect(model.doGenerateCalls).toHaveLength(1);
  expect(model.doGenerateCalls[0].providerOptions).toMatchObject({
    openai: { reasoningEffort: "none" },
  });

  const url = new URL(result.data.href, "http://localhost");
  expect(url.pathname).toBe(`/a/${context.appId}/logs`);
  const view = resolveLogStateFromSearchParams(url.searchParams);
  expect(view.filters.activeFilters).toEqual([filter]);
  expect(view.sortBy).toBe("timestamp");
  expect(view.time.kind).toBe("range");
  if (view.time.kind !== "range") throw new Error("Expected a calendar week");
  const start = new Date(view.time.start);
  const end = new Date(view.time.end);
  expect(start.getUTCDay()).toBe(0); // Monday midnight in Harare
  expect(start.getUTCHours()).toBe(22);
  expect(end.getTime() - start.getTime()).toBe(7 * 86_400_000);

  expect(await usage.getUsage(context)).toMatchObject({
    success: true,
    data: { usedCredits: 0 },
  });
  expect(
    await scout.completeNavigation(
      { ...result.data, href: `/a/${context.appId}/traces` },
      context,
    ),
  ).toMatchObject({ success: false });
  expect(
    await scout.completeNavigation(result.data, {
      ...context,
      userId: "other",
    }),
  ).toMatchObject({ success: false });
  expect(await usage.getUsage(context)).toMatchObject({
    success: true,
    data: { usedCredits: 0 },
  });

  const results = await Promise.all([
    scout.completeNavigation(result.data, context),
    scout.completeNavigation(result.data, context),
  ]);
  expect(results).toEqual([
    { success: true, data: { credits: 1 } },
    { success: true, data: { credits: 1 } },
  ]);
  expect(await usage.getUsage(context)).toMatchObject({
    success: true,
    data: { usedCredits: 1 },
  });
});

test("Scout resolves dashboards by real app-scoped IDs and charges one selected match", async () => {
  const { context, logger, usage } = await seedApp();
  const other = await createApp(db, { organizationId: context.organizationId });
  await db.insert(dashboard).values([
    {
      id: "dash_reliability",
      appId: context.appId,
      name: "Checkout Reliability",
    },
    { id: "dash_volume", appId: context.appId, name: "Checkout Volume" },
    { id: "dash_elsewhere", appId: other.id, name: "Checkout Other App" },
  ]);

  const scout = new ScoutNavigationService({
    db,
    logger,
    usage,
    dashboards: new DashboardService(db, null as never, logger),
    model: new MockLanguageModelV4({
      doGenerate: [
        output({
          destination: "dashboards",
          selection: "named",
          name: "Checkout Reliability",
        }),
        output({
          destination: "dashboards",
          selection: "named",
          name: "Checkout",
        }),
      ],
    }),
  });

  const exact = await scout.resolveNavigation(
    {
      text: "Open the Checkout Reliability dashboard",
      timeZone: "Africa/Harare",
    },
    context,
  );
  expect(exact).toMatchObject({
    success: true,
    data: { href: `/a/${context.appId}/dashboards/dash_reliability` },
  });

  const ambiguous = await scout.resolveNavigation(
    { text: "Open the Checkout dashboard", timeZone: "Africa/Harare" },
    context,
  );
  if (!ambiguous.success || ambiguous.data.kind !== "choices")
    throw new Error("Expected dashboard choices");
  expect(ambiguous.data.choices).toEqual([
    {
      label: "Checkout Reliability",
      href: `/a/${context.appId}/dashboards/dash_reliability`,
    },
    {
      label: "Checkout Volume",
      href: `/a/${context.appId}/dashboards/dash_volume`,
    },
  ]);
  expect(await usage.getUsage(context)).toMatchObject({
    data: { usedCredits: 0 },
  });

  const id = ambiguous.data.id;
  expect(
    await scout.completeNavigation(
      { id, href: `/a/${other.id}/dashboards/dash_elsewhere` },
      context,
    ),
  ).toMatchObject({ success: false });
  const [a, b] = ambiguous.data.choices;
  const settlements = await Promise.all([
    scout.completeNavigation({ id, href: a.href }, context),
    scout.completeNavigation({ id, href: b.href }, context),
  ]);
  expect(settlements.filter(({ success }) => success)).toHaveLength(1);
  const winner = settlements[0].success ? a : b;
  expect(
    await scout.completeNavigation({ id, href: winner.href }, context),
  ).toMatchObject({ success: true, data: { credits: 1 } });
  expect(await usage.getUsage(context)).toMatchObject({
    data: { usedCredits: 1 },
  });
});

test("Scout resolves the latest matching trace through the scoped telemetry query", async () => {
  const { context, logger, usage } = await seedApp();
  const filters = [
    { attribute: "service.name", operator: "eq", value: "checkout" },
    {
      attribute: "deployment.environment",
      operator: "eq",
      value: "production",
    },
    { attribute: "trace.status", operator: "eq", value: "error" },
  ];
  const traceId = "a".repeat(32);
  const getTraces = vi.fn().mockResolvedValue(
    ok({
      traces: [{ trace_id: traceId, display_name: "Checkout" }],
      nextCursor: null,
    }),
  );
  const scout = new ScoutNavigationService({
    db,
    logger,
    usage,
    traces: { getTraces } satisfies Pick<TracesService, "getTraces">,
    model: new MockLanguageModelV4({
      doGenerate: output({
        destination: "traces",
        selection: "latest",
        period: "last_hour",
        filters,
      }),
    }),
  });
  const result = await scout.resolveNavigation(
    {
      text: "Open the latest failed production checkout trace in the last hour",
      timeZone: "Africa/Harare",
    },
    context,
  );
  expect(getTraces).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      conditions: filters,
      limit: 1,
      sortBy: "start_time",
      sortOrder: "desc",
      time: { kind: "preset", preset: "last_hour" },
    }),
    { appId: context.appId },
  );
  expect(result).toMatchObject({
    success: true,
    data: { href: `/a/${context.appId}/traces/${traceId}` },
  });
});

test("Scout changes the current Logs time range without removing existing filters", async () => {
  const { context, logger, usage } = await seedApp();
  const start = "2026-11-01T22:00:00.000Z";
  const end = "2026-11-02T22:00:00.000Z";
  const currentFilter = {
    attribute: "service",
    operator: "eq",
    value: "checkout",
  };
  const current = new URLSearchParams({
    preset: "last_hour",
    filter: JSON.stringify(currentFilter),
    sort: "severity",
    order: "asc",
  });
  const scout = new ScoutNavigationService({
    db,
    logger,
    usage,
    model: new MockLanguageModelV4({
      doGenerate: output({
        selection: "current",
        period: "custom",
        start,
        end,
      }),
    }),
  });
  const result = await scout.resolveNavigation(
    {
      text: "Keep these filters and show yesterday",
      timeZone: "Africa/Harare",
      currentHref: `/a/${context.appId}/logs?${current}`,
    },
    context,
  );
  if (!result.success || result.data.kind !== "destination")
    throw new Error("Expected a single Logs destination");
  const view = resolveLogStateFromSearchParams(
    new URL(result.data.href, "http://localhost").searchParams,
  );
  expect(view).toMatchObject({
    filters: { activeFilters: [currentFilter] },
    sortBy: "severity",
    sortOrder: "asc",
    time: { kind: "range", start, end },
  });
});

test("concurrent navigation receipts cannot spend the last credit twice", async () => {
  const { context, logger, usage } = await seedApp();
  const scout = new ScoutNavigationService({ db, logger, model: null, usage });
  const href = `/a/${context.appId}/logs`;
  const ids = [genId("nav"), genId("nav")];
  await db
    .update(organizationUsage)
    .set({ chatCreditsUsed: 99 })
    .where(eq(organizationUsage.organizationId, context.organizationId));
  await db
    .insert(scoutNavigation)
    .values(ids.map((id) => ({ id, ...context, href, credits: 1 })));
  const results = await Promise.all(
    ids.map((id) => scout.completeNavigation({ id, href }, context)),
  );
  expect(results.filter((result) => result.success)).toHaveLength(1);
  expect(await usage.getUsage(context)).toMatchObject({
    success: true,
    data: { usedCredits: 100 },
  });
  const receipts = await db.query.scoutNavigation.findMany({
    where: eq(scoutNavigation.organizationId, context.organizationId),
  });
  expect(receipts.filter((receipt) => receipt.completedAt)).toHaveLength(1);
});
