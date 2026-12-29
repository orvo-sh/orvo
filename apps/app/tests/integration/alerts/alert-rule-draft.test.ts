import { createRuleEditorController } from "$lib/alerts/rule-editor-controller";
import { createEmptyAlertRuleForm } from "$lib/alerts";
import { AlertRuleService } from "$lib/server/services/alert-rule";
import { getDb, getDbClient, eq } from "@repo/db";
import { alertRule, user } from "@repo/db/schema";
import { AlertRuleDraftCleanupWorker } from "$lib/server/workers/alert-rule-draft-cleanup-worker";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp, createOrganization } from "../../helpers/app-fixtures";
import { createTestLogger } from "../../helpers/logger";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";

let container: Awaited<ReturnType<typeof startPostgresContainer>>;
let service: AlertRuleService;
let db: ReturnType<typeof getDb>;
let context: { appId: string; userId: string };

beforeAll(async () => {
  container = await startPostgresContainer();
  db = getDb(container.getConnectionUri());
  await applyPostgresMigrations(db);
  const org = await createOrganization(db);
  const app = await createApp(db, { organizationId: org.id });
  await db.insert(user).values({
    id: "draft-test-user",
    name: "Draft test",
    email: "draft@example.com",
  });
  context = { appId: app.id, userId: "draft-test-user" };
  service = new AlertRuleService(db, createTestLogger() as never);
});

afterAll(async () => {
  if (container) {
    await getDbClient(container.getConnectionUri()).end();
    await stopPostgresContainer(container);
  }
});

test("draft persists, rejects activation until valid, and becomes active on save", async () => {
  const created = await service.createAlertRuleDraft(context);
  expect(created.success).toBe(true);
  if (!created.success) throw new Error(created.error);
  const id = created.data.id;
  const draft = await service.getAlertRule(id, context);
  expect(draft.success && draft.data.rule).toMatchObject({
    id,
    name: "",
    isDraft: true,
    isEnabled: false,
  });
  expect(
    (await service.setAlertRuleEnabled({ id, isEnabled: true }, context))
      .success,
  ).toBe(false);
  expect(
    (
      await service.updateAlertRule(
        {
          ...createEmptyAlertRuleForm(),
          metricName: "$request.error_rate",
          metricAggregation: "avg",
          metricType: "gauge",
          metricUnit: "%",
          id,
        },
        context,
      )
    ).success,
  ).toBe(false);
  expect(
    (
      await service.updateAlertRule(
        {
          ...createEmptyAlertRuleForm(),
          metricName: "$request.error_rate",
          metricAggregation: "avg",
          metricType: "gauge",
          metricUnit: "%",
          id,
          name: "High error rate",
        },
        context,
      )
    ).success,
  ).toBe(true);
  const saved = await service.getAlertRule(id, context);
  expect(saved.success && saved.data.rule).toMatchObject({
    id,
    name: "High error rate",
    isDraft: false,
    isEnabled: true,
  });

  await service.setAlertRuleEnabled({ id, isEnabled: false }, context);
  await service.updateAlertRule(
    {
      ...createEmptyAlertRuleForm(),
      metricName: "$request.error_rate",
      metricAggregation: "avg",
      metricType: "gauge",
      metricUnit: "%",
      id,
      name: "Renamed rule",
    },
    context,
  );
  const disabled = await service.getAlertRule(id, context);
  expect(disabled.success && disabled.data.rule).toMatchObject({
    isDraft: false,
    isEnabled: false,
  });
  const otherApp = { ...context, appId: "another-app" };
  expect((await service.getAlertRule(id, otherApp)).success).toBe(false);
});

const createDraft = async () => {
  const result = await service.createAlertRuleDraft(context);
  if (!result.success) throw new Error(result.error);
  return result.data.id;
};

test("discard is idempotent, scoped to the creator and app, and protects saved rules", async () => {
  const id = await createDraft();
  await service.discardAlertRuleDraft(id, { ...context, appId: "another-app" });
  await service.discardAlertRuleDraft(id, {
    ...context,
    userId: "another-user",
  });
  expect((await service.getAlertRule(id, context)).success).toBe(true);
  await service.discardAlertRuleDraft(id, context);
  expect((await service.getAlertRule(id, context)).success).toBe(false);
  expect((await service.discardAlertRuleDraft(id, context)).success).toBe(true);
  const savedId = await createDraft();
  await service.updateAlertRule(
    {
      ...createEmptyAlertRuleForm(),
      metricName: "$request.error_rate",
      metricAggregation: "avg",
      metricType: "gauge",
      metricUnit: "%",
      id: savedId,
      name: "Saved elsewhere",
    },
    context,
  );
  await service.discardAlertRuleDraft(savedId, context);
  expect((await service.getAlertRule(savedId, context)).success).toBe(true);
});

test("daily cleanup removes only inactive empty drafts and preserves recently active or saved rules", async () => {
  const staleId = await createDraft();
  const activeId = await createDraft();
  const savedId = await createDraft();
  const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
  for (const id of [staleId, activeId, savedId]) {
    await db
      .update(alertRule)
      .set({ updatedAt: old })
      .where(eq(alertRule.id, id));
  }
  await service.touchAlertRuleDraft(activeId, context);
  await service.updateAlertRule(
    {
      ...createEmptyAlertRuleForm(),
      metricName: "$request.error_rate",
      metricAggregation: "avg",
      metricType: "gauge",
      metricUnit: "%",
      id: savedId,
      name: "Saved rule",
    },
    context,
  );
  await db
    .update(alertRule)
    .set({ updatedAt: old })
    .where(eq(alertRule.id, savedId));
  const worker = new AlertRuleDraftCleanupWorker(
    createTestLogger() as never,
    db,
  );
  await worker.execute();
  expect((await service.getAlertRule(staleId, context)).success).toBe(false);
  expect((await service.getAlertRule(activeId, context)).success).toBe(true);
  expect((await service.getAlertRule(savedId, context)).success).toBe(true);
});

test("a save racing with discard never reports a successful save of a missing rule", async () => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = await createDraft();
    const [saved] = await Promise.all([
      service.updateAlertRule(
        {
          ...createEmptyAlertRuleForm(),
          metricName: "$request.error_rate",
          metricAggregation: "avg",
          metricType: "gauge",
          metricUnit: "%",
          id,
          name: "Concurrent save",
        },
        context,
      ),
      service.discardAlertRuleDraft(id, context),
    ]);
    if (saved.success) {
      const result = await service.getAlertRule(id, context);
      expect(result.success && result.data.rule.isDraft).toBe(false);
    }
  }
});

test("create and update reject impossible error rates without saving them", async () => {
  const id = await createDraft();
  const condition = {
    ...createEmptyAlertRuleForm(),
    name: "Error percentage",
    metricName: "$request.error_rate",
    metricType: "gauge",
    metricAggregation: "avg" as const,
    metricUnit: "%",
  };
  for (const threshold of [-1, 100.01, 102102]) {
    for (const result of [
      await service.createAlertRule({ ...condition, threshold }, context),
      await service.updateAlertRule({ ...condition, id, threshold }, context),
    ]) {
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error).toContain("between 0 and 100%");
    }
  }
  const draft = await service.getAlertRule(id, context);
  expect(draft.success && draft.data.rule.isDraft).toBe(true);
  for (const threshold of [0, 100]) {
    expect(
      (await service.updateAlertRule({ ...condition, id, threshold }, context))
        .success,
    ).toBe(true);
    const saved = await service.getAlertRule(id, context);
    expect(saved.success && saved.data.rule.threshold).toBe(threshold);
  }
});

test("a streamed Scout turn resumes after browser actions and saves without replaying history", async () => {
  const { MockLanguageModelV4, simulateReadableStream } =
    await import("ai/test");
  const { createStreamChat } =
    await import("$lib/server/services/chat/methods/stream-chat");
  const { chat, chatMessage } = await import("@repo/db/schema");
  const id = await createDraft();
  const currentApp = await db.query.app.findFirst({
    where: (app, { eq }) => eq(app.id, context.appId),
  });
  const scoped = { ...context, organizationId: currentApp!.organizationId };
  const chatId = "live-editor-stream-test";
  await db.insert(chat).values({
    id: chatId,
    appId: context.appId,
    organizationId: scoped.organizationId,
    createdBy: context.userId,
    title: "Build error rule",
  });
  const target = { editorId: "stream-editor", ruleId: id };
  let form = createEmptyAlertRuleForm();
  const editor = createRuleEditorController({
    ...target,
    isActive: () => true,
    getForm: () => form,
    setForm: (next) => {
      form = next;
    },
    getTab: () => "condition",
    reveal: async () => {},
    getDestinations: () => [],
    loadMetric: async () => ({ type: "gauge", unit: "%", isMonotonic: false }),
    refreshDestinations: async () => {},
    createDestination: async () => ({ success: false }),
    save: async (visible) =>
      service.updateAlertRule({ ...visible, id }, context),
  });
  const calls = [
    { toolName: "get_rule_editor", input: target },
    {
      toolName: "edit_rule_condition",
      input: {
        ...target,
        revision: 0,
        condition: {
          name: "Streamed error rule",
          metricName: "$request.error_rate",
          threshold: 8,
        },
      },
    },
    { toolName: "save_rule", input: { ...target, revision: 1 } },
  ];
  let step = 0;
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const call = calls[step++];
      const content = call
        ? [
            {
              type: "tool-call" as const,
              toolCallId: `editor-stream-call-${step}`,
              toolName: call.toolName,
              input: JSON.stringify(call.input),
            },
          ]
        : [
            { type: "text-start" as const, id: "text-1" },
            {
              type: "text-delta" as const,
              id: "text-1",
              delta: "Saved the rule.",
            },
            { type: "text-end" as const, id: "text-1" },
          ];
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "stream-start" as const, warnings: [] },
            ...content,
            {
              type: "finish" as const,
              finishReason: {
                unified: call ? ("tool-calls" as const) : ("stop" as const),
                raw: undefined,
              },
              usage: {
                inputTokens: {
                  total: 10,
                  noCache: 10,
                  cacheRead: 0,
                  cacheWrite: 0,
                },
                outputTokens: { total: 10, text: 10, reasoning: 0 },
              },
            },
          ],
        }),
      };
    },
  });
  const stream = createStreamChat({
    db,
    logger: createTestLogger() as never,
    model,
    chatUsageService: {
      startRun: async () => ({
        success: true,
        data: { id: "run_test", creditLimit: 1000 },
      }),
      finishRun: async () => undefined,
      canStart: async () => ({ success: true }),
      recordUsage: async () => ({ success: true }),
    } as never,
    toolServices: { alertRuleService: service } as never,
    toolApprovalSecret: "stream-test-secret",
    cdnBaseUrl: "https://cdn.example.com/",
    contextPolicy: {
      contextTokens: 272_000,
      outputReserveTokens: 32_000,
      compactAtRatio: 0.75,
      leaseMs: 60_000,
      maxRunMs: 900_000,
    },
  });
  let incoming: {
    id: string;
    role: "user" | "assistant";
    parts: Array<Record<string, unknown>>;
  } = {
    id: "user-stream-editor",
    role: "user",
    parts: [
      {
        type: "text",
        text: "Create and save a rule for an error rate above 8%.",
      },
    ],
  };
  for (let index = 0; index < 4; index++) {
    const response = await stream(
      { id: chatId, ruleEditor: target, message: incoming },
      scoped,
    );
    const body = await response.text();
    expect(response.status, body).toBe(200);
    expect(body).not.toContain('"type":"error"');
    expect(body).not.toContain("tool-approval-request");
    const rows = await db
      .select()
      .from(chatMessage)
      .where(eq(chatMessage.chatId, chatId));
    const last = rows.sort((a, b) => a.position - b.position).at(-1)!;
    expect(last.role).toBe("assistant");
    incoming = {
      id: last.id,
      role: "assistant",
      parts: structuredClone(last.parts),
    };
    for (const part of incoming.parts) {
      if (part.state !== "input-available") continue;
      const name = String(
        part.toolName ?? String(part.type).replace(/^tool-/, ""),
      );
      part.output = await editor.execute(name, part.input);
      part.state = "output-available";
    }
  }
  expect(step).toBe(4);
  const saved = await service.getAlertRule(id, context);
  expect(saved).toMatchObject({
    success: true,
    data: {
      rule: { isDraft: false, name: "Streamed error rule", threshold: 8 },
    },
  });
  expect(JSON.stringify(model.doStreamCalls.at(-1)?.prompt)).toContain(
    '"saved":true',
  );
});
