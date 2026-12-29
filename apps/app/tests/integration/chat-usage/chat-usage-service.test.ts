import { createStreamChat } from "$lib/server/services/chat/methods/stream-chat";
import { ChatUsageService } from "$lib/server/services/chat-usage";
import { createSyncStripeSubscriptionState } from "$lib/server/services/billing/shared";
import { eq, type DB } from "@repo/db";
import { chat, organization, organizationUsage, user } from "@repo/db/schema";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type Stripe from "stripe";

import {
  applyPostgresMigrations,
  createApp,
  createOrganization,
  createTestLogger,
  getTestDb,
  startPostgresContainer,
  stopPostgresContainer,
  truncatePostgresTables,
} from "../../helpers";

describe("ChatUsageService", () => {
  let container: Awaited<ReturnType<typeof startPostgresContainer>>;
  let db: DB;
  let service: ChatUsageService;

  beforeAll(async () => {
    container = await startPostgresContainer();
    db = getTestDb(container.getConnectionUri());
    await applyPostgresMigrations(db);
    service = new ChatUsageService({ db, logger: createTestLogger() as never });
  });

  beforeEach(async () => {
    await truncatePostgresTables(db, ["organization_usage", "organization"]);

    const currentOrganization = await createOrganization(db, {
      id: "org_chat_usage",
      slug: "chat-usage-org",
      billingPlan: "pro",
      billingStatus: "active",
    });
    await db.insert(organizationUsage).values({
      id: "orgu_chat_usage",
      organizationId: currentOrganization.id,
      logsRetentionDays: 30,
      tracesRetentionDays: 30,
      metricsRetentionDays: 30,
      currentPeriodStart: new Date(Date.now() - 24 * 60 * 60 * 1_000),
      currentPeriodEnd: new Date(Date.now() + 29 * 24 * 60 * 60 * 1_000),
      ingestLimitBytes: 150 * Math.pow(1024, 3),
      chatCreditsIncluded: 1_200,
    });
  });

  afterAll(async () => {
    if (container) await stopPostgresContainer(container);
  });

  test("reports the included plan allowance before any usage", async () => {
    const usage = await service.getUsage({
      organizationId: "org_chat_usage",
    });
    expect(usage).toMatchObject({
      success: true,
      data: {
        includedCredits: 1_200,
        usedCredits: 0,
        remainingCredits: 1_200,
      },
    });
  });

  test("charges usage against the organization_usage counter", async () => {
    const result = await service.recordUsage(
      [
        {
          inputTokens: 125,
          outputTokens: 75,
          totalTokens: 200,
        },
      ],
      { organizationId: "org_chat_usage" },
    );
    expect(result).toMatchObject({
      success: true,
      data: { credits: 1 },
    });

    const [usage] = await db
      .select({ chatCreditsUsed: organizationUsage.chatCreditsUsed })
      .from(organizationUsage)
      .where(eq(organizationUsage.organizationId, "org_chat_usage"));
    expect(usage.chatCreditsUsed).toBe(1);

    const currentUsage = await service.getUsage({
      organizationId: "org_chat_usage",
    });
    expect(currentUsage).toMatchObject({
      success: true,
      data: { usedCredits: 1, remainingCredits: 1_199 },
    });
  });

  test("charges every investigation model call, including reasoning and the title, once", async () => {
    const organizationId = "org_chat_usage";
    const userId = "usr_metering";
    const chatId = "chat_metering";
    await db
      .insert(user)
      .values({
        id: userId,
        name: "Metering test",
        email: "metering@test.example",
      })
      .onConflictDoNothing();
    const app = await createApp(db, { organizationId });
    await db.insert(chat).values({
      id: chatId,
      title: "New chat",
      organizationId,
      appId: app.id,
      createdBy: userId,
    });
    const tokens = (input: number, output: number, reasoning: number) => ({
      inputTokens: {
        total: input,
        noCache: input,
        cacheRead: 0,
        cacheWrite: 0,
      },
      outputTokens: { total: output, text: output - reasoning, reasoning },
    });
    const stop = { unified: "stop" as const, raw: undefined };
    let step = 0;
    const model = new MockLanguageModelV4({
      doStream: async () => {
        const first = step++ === 0;
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: "stream-start", warnings: [] },
              ...(first
                ? [
                    {
                      type: "tool-call" as const,
                      toolCallId: "load",
                      toolName: "load_skill",
                      input: JSON.stringify({ name: "investigation" }),
                    },
                  ]
                : [
                    { type: "text-start" as const, id: "answer" },
                    {
                      type: "text-delta" as const,
                      id: "answer",
                      delta: "Investigation complete.",
                    },
                    { type: "text-end" as const, id: "answer" },
                  ]),
              {
                type: "finish",
                finishReason: first
                  ? { unified: "tool-calls", raw: undefined }
                  : stop,
                usage: first ? tokens(2_000, 500, 400) : tokens(650, 310, 250),
              },
            ],
          }),
        };
      },
      doGenerate: async () => ({
        content: [{ type: "text", text: "Investigate checkout errors" }],
        finishReason: stop,
        usage: tokens(9_000, 100, 0),
        warnings: [],
      }),
    });
    const stream = createStreamChat({
      db,
      logger: createTestLogger() as never,
      model,
      chatUsageService: service,
      toolServices: {} as never,
      toolApprovalSecret: "metering-test",
      cdnBaseUrl: "https://cdn.example.com/",
      contextPolicy: {
        contextTokens: 272_000,
        outputReserveTokens: 32_000,
        compactAtRatio: 0.75,
        leaseMs: 60_000,
        maxRunMs: 900_000,
      },
    });
    const response = await stream(
      {
        id: chatId,
        message: {
          id: "msg_metering",
          role: "user",
          parts: [{ type: "text", text: "Investigate checkout errors" }],
        },
      },
      { organizationId, appId: app.id, userId },
    );
    const body = await response.text();
    expect(response.status, body).toBe(200);
    expect(body).toContain("Investigation complete.");
    expect(step).toBe(2);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await service.getUsage({ organizationId })).toMatchObject({
      success: true,
      data: { usedCredits: 5, remainingCredits: 1_195 },
    });
  });

  test("records concurrent usage without losing increments", async () => {
    await Promise.all(
      Array.from({ length: 10 }, () =>
        service.recordUsage([{ totalTokens: 100 }], {
          organizationId: "org_chat_usage",
        }),
      ),
    );

    const usage = await service.getUsage({
      organizationId: "org_chat_usage",
    });
    expect(usage).toMatchObject({
      success: true,
      data: { usedCredits: 10, remainingCredits: 1_190 },
    });
  });

  test("blocks trial chats once the period allowance is exhausted", async () => {
    await db
      .update(organization)
      .set({ billingStatus: "trialing" })
      .where(eq(organization.id, "org_chat_usage"));
    await db
      .update(organizationUsage)
      .set({ chatCreditsUsed: 1_200 })
      .where(eq(organizationUsage.organizationId, "org_chat_usage"));

    const canStart = await service.canStart({
      organizationId: "org_chat_usage",
    });
    expect(canStart.success).toBe(false);
  });

  test("allows active subscriptions to use metered overage", async () => {
    await db
      .update(organizationUsage)
      .set({ chatCreditsUsed: 1_200, scoutOverageEnabled: true })
      .where(eq(organizationUsage.organizationId, "org_chat_usage"));

    const canStart = await service.canStart({
      organizationId: "org_chat_usage",
    });
    expect(canStart.success).toBe(true);
  });

  test("blocks active subscriptions when automatic overage is disabled", async () => {
    await db
      .update(organizationUsage)
      .set({ chatCreditsUsed: 1_200 })
      .where(eq(organizationUsage.organizationId, "org_chat_usage"));

    const canStart = await service.canStart({
      organizationId: "org_chat_usage",
    });
    expect(canStart.success).toBe(false);
  });

  test("blocks Scout usage when its monthly overage budget is reached", async () => {
    await db
      .update(organizationUsage)
      .set({
        chatCreditsUsed: 2_200,
        scoutOverageEnabled: true,
        scoutOverageBudgetCents: 100,
      })
      .where(eq(organizationUsage.organizationId, "org_chat_usage"));

    const canStart = await service.canStart({
      organizationId: "org_chat_usage",
    });
    expect(canStart.success).toBe(false);
  });

  test("does not grant unmetered Scout usage to a legacy plan", async () => {
    await db
      .update(organization)
      .set({ billingPlan: "starter" })
      .where(eq(organization.id, "org_chat_usage"));
    await db
      .update(organizationUsage)
      .set({ chatCreditsUsed: 1_200, scoutOverageEnabled: true })
      .where(eq(organizationUsage.organizationId, "org_chat_usage"));

    const canStart = await service.canStart({
      organizationId: "org_chat_usage",
    });
    expect(canStart.success).toBe(false);
  });

  test("resets period usage when Stripe advances the billing period", async () => {
    await db
      .update(organizationUsage)
      .set({
        logsIngestedBytes: 10,
        tracesIngestedBytes: 20,
        metricsIngestedBytes: 30,
        chatCreditsUsed: 40,
        stripeIngestBytesReported: 60,
        stripeChatCreditsReported: 40,
        notified70At: new Date(),
      })
      .where(eq(organizationUsage.organizationId, "org_chat_usage"));

    const periodStart = Math.floor(Date.now() / 1_000) + 60;
    await createSyncStripeSubscriptionState({
      stripe: {} as never,
      logger: createTestLogger(),
      db,
      config: { trialDays: 14 },
    })({
      organizationId: "org_chat_usage",
      plan: "pro",
      stripeSubscription: {
        id: "sub_chat_usage",
        customer: "cus_chat_usage",
        status: "active",
        trial_start: null,
        trial_end: null,
        cancel_at_period_end: false,
        cancel_at: null,
        canceled_at: null,
        ended_at: null,
        schedule: null,
        items: {
          data: [
            {
              current_period_start: periodStart,
              current_period_end: periodStart + 30 * 24 * 60 * 60,
              quantity: 1,
              price: { recurring: { interval: "month" } },
            },
          ],
        },
      } as Stripe.Subscription,
    });

    const usage = await db.query.organizationUsage.findFirst({
      where: eq(organizationUsage.organizationId, "org_chat_usage"),
    });
    expect(usage).toMatchObject({
      logsIngestedBytes: 0,
      tracesIngestedBytes: 0,
      metricsIngestedBytes: 0,
      chatCreditsIncluded: 1_200,
      chatCreditsUsed: 0,
      stripeIngestBytesReported: 0,
      stripeChatCreditsReported: 0,
      notified70At: null,
    });
  });
  test("concurrent runs share one allowance and expired leases cannot be released by a stale owner", async () => {
    const context = { organizationId: "org_chat_usage" };
    const results = await Promise.all([
      service.startRun(context),
      service.startRun(context),
    ]);
    expect(results.filter((result) => result.success)).toHaveLength(1);
    const first = results.find((result) => result.success)!;
    if (!first.success) throw new Error("No run was admitted");
    await db
      .update(organizationUsage)
      .set({ scoutRunExpiresAt: new Date(Date.now() - 1000) });
    const next = await service.startRun(context);
    expect(next.success).toBe(true);
    if (!next.success) throw new Error(next.error);
    await service.finishRun({ id: first.data.id }, context);
    expect((await service.startRun(context)).success).toBe(false);
    await service.recordUsage([{ totalTokens: 10_000_000 }], context);
    await service.finishRun({ id: next.data.id }, context);
    expect((await service.startRun(context)).success).toBe(false);
  });
  test("self-hosted Scout admits an unbilled organization, enforces its allowance, and renews an expired month", async () => {
    const org = await createOrganization(db, { id: "org_self_hosted" });
    await db
      .update(organization)
      .set({ billingPlan: null, billingStatus: null })
      .where(eq(organization.id, org.id));
    const selfHosted = new ChatUsageService({
      db,
      logger: createTestLogger() as never,
      selfHosted: { credits: 2, retentionDays: 30 },
    });
    const context = { organizationId: org.id };
    const run = await selfHosted.startRun(context);
    expect(run).toMatchObject({ success: true, data: { creditLimit: 2 } });
    if (!run.success) throw new Error(run.error);
    await selfHosted.recordUsage([{ totalTokens: 20000 }], context);
    await selfHosted.finishRun({ id: run.data.id }, context);
    expect((await selfHosted.startRun(context)).success).toBe(false);
    await db
      .update(organizationUsage)
      .set({ currentPeriodEnd: new Date(0) })
      .where(eq(organizationUsage.organizationId, org.id));
    expect(await selfHosted.getUsage(context)).toMatchObject({
      success: true,
      data: { remainingCredits: 2, usedCredits: 0, canUseOverage: false },
    });
  });
});
