import {
  ChatUsageService,
  sumChatUsage,
} from "$lib/server/services/chat-usage";
import { createGetChat } from "$lib/server/services/chat/methods/get-chat";
import { createStreamChat } from "$lib/server/services/chat/methods/stream-chat";
import { claimChatRun } from "$lib/server/services/chat/run-lease";
import { createChatHistoryTool } from "$lib/server/services/chat/tools/chat-history";
import { asc, eq, sql, type DB } from "@repo/db";
import {
  chat,
  chatCompaction,
  chatMessage,
  chatRunLease,
  organizationUsage,
  user,
} from "@repo/db/schema";
import { genId } from "@repo/utils";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  applyPostgresMigrations,
  createApp,
  createOrganization,
  createTestLogger,
  getTestDb,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers";
import {
  createFakeOpenAI,
  type FakeRequest,
  type FakeTurn,
} from "../../helpers/openai-responses";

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

// Small enough that a synthetic trace investigation crosses it, large enough for the real
// Scout instructions and tool schemas.
const contextPolicy = {
  contextTokens: 80_000,
  outputReserveTokens: 4_000,
  compactAtRatio: 0.5,
  leaseMs: 60_000,
  maxRunMs: 900_000,
};

const seedChat = async () => {
  const org = await createOrganization(db);
  const app = await createApp(db, { organizationId: org.id! });
  const userId = genId("usr");
  await db
    .insert(user)
    .values({ id: userId, name: "Scout User", email: `${userId}@example.com` });
  await db.insert(organizationUsage).values({
    id: genId("orgu"),
    organizationId: org.id!,
    logsRetentionDays: 30,
    tracesRetentionDays: 30,
    metricsRetentionDays: 30,
    currentPeriodStart: new Date(Date.now() - 86_400_000),
    currentPeriodEnd: new Date(Date.now() + 86_400_000),
    ingestLimitBytes: 1_000_000,
    chatCreditsIncluded: 10_000,
  });
  const chatId = genId("chat");
  await db.insert(chat).values({
    id: chatId,
    organizationId: org.id!,
    appId: app.id!,
    title: "Checkout investigation",
    createdBy: userId,
  });
  return {
    chatId,
    context: { organizationId: org.id!, appId: app.id!, userId },
  };
};

// Synthetic, customer-free trace evidence shaped like a real get_trace result.
const traceTurn = (index: number) => [
  {
    id: `user_trace_${index}`,
    role: "user" as const,
    parts: [{ type: "text", text: `Investigate checkout trace ${index}` }],
  },
  {
    id: `assistant_trace_${index}`,
    role: "assistant" as const,
    parts: [
      { type: "step-start" },
      {
        type: "tool-get_trace",
        toolCallId: `call_trace_${index}`,
        state: "output-available",
        input: {
          intent: "Read the slow checkout trace",
          traceId: `trace_${index}`,
        },
        output: {
          data: {
            traceId: `trace_${index}`,
            spans: Array.from({ length: 30 }, (_, span) => ({
              spanId: `span_${index}_${span}`,
              name: span === 7 ? "payment.authorize" : `checkout.step_${span}`,
              durationMs: span === 7 ? 4_200 + index : 12 + span,
              attributes: {
                "http.route": "/checkout",
                "synthetic.note": "n".repeat(450),
              },
            })),
          },
        },
      },
      { type: "text", text: `Trace ${index}: payment.authorize dominates.` },
    ],
    metadata: { finishReason: "stop" },
  },
];

const insertMessages = async (
  chatId: string,
  messages: Array<{
    id: string;
    role: "user" | "assistant";
    parts: Array<Record<string, unknown>>;
    metadata?: Record<string, unknown>;
  }>,
) => {
  const [{ next }] = await db
    .select({
      next: sql<number>`coalesce(max(${chatMessage.position}) + 1, 0)::int`,
    })
    .from(chatMessage)
    .where(eq(chatMessage.chatId, chatId));
  await db.insert(chatMessage).values(
    messages.map((message, index) => ({
      ...message,
      chatId,
      position: next + index,
    })),
  );
};

const isCompaction = (request: FakeRequest) =>
  request.input.at(-1)?.type === "compaction_trigger";

const createScout = (
  respond?: (
    request: FakeRequest,
    index: number,
    signal?: AbortSignal,
  ) => FakeTurn | Response | Promise<FakeTurn | Response>,
  options: {
    policy?: typeof contextPolicy;
    toolServices?: Record<string, unknown>;
  } = {},
) => {
  let compactions = 0;
  const openai = createFakeOpenAI(
    respond ??
      ((request) =>
        isCompaction(request)
          ? {
              output: [
                {
                  type: "compaction",
                  id: `cmp_${compactions}`,
                  encrypted_content: `enc_window_${compactions++}`,
                },
              ],
              usage: { input_tokens: 40_000, output_tokens: 1_000 },
            }
          : {
              output: [
                {
                  type: "message",
                  id: genId("msg"),
                  text: "Sampled more spans.",
                },
              ],
              usage: { input_tokens: 2_000, output_tokens: 100 },
            }),
  );
  const usage = new ChatUsageService({
    db,
    logger: createTestLogger() as never,
  });
  const stream = createStreamChat({
    db,
    logger: createTestLogger() as never,
    model: openai.model("gpt-5"),
    chatUsageService: usage,
    toolServices: (options.toolServices ?? {}) as never,
    toolApprovalSecret: "compaction-test-secret",
    cdnBaseUrl: "https://cdn.example.com/",
    contextPolicy: options.policy ?? contextPolicy,
  });
  const send = (
    chatId: string,
    context: {
      organizationId: string;
      appId: string;
      userId: string;
      abortSignal?: AbortSignal;
    },
    text: string,
  ) =>
    stream(
      {
        id: chatId,
        message: {
          id: genId("msg"),
          role: "user",
          parts: [{ type: "text", text }],
        },
      },
      context,
    );
  return { openai, send, stream };
};

const inputShape = (request: FakeRequest) =>
  request.input.map(
    (item) => (item.type as string | undefined) ?? (item.role as string),
  );

const storedMessages = (chatId: string) =>
  db
    .select()
    .from(chatMessage)
    .where(eq(chatMessage.chatId, chatId))
    .orderBy(asc(chatMessage.position));

const compactions = (chatId: string) =>
  db
    .select()
    .from(chatCompaction)
    .where(eq(chatCompaction.chatId, chatId))
    .orderBy(asc(chatCompaction.createdAt));

const lease = async (chatId: string) =>
  (
    await db.select().from(chatRunLease).where(eq(chatRunLease.chatId, chatId))
  )[0];

describe("native Scout compaction", () => {
  test("an oversized trace investigation compacts natively, then reloads and compacts again without losing context", async () => {
    const { chatId, context } = await seedChat();
    const seeded = Array.from({ length: 16 }, (_, index) =>
      traceTurn(index),
    ).flat();
    await insertMessages(chatId, seeded);
    const scout = createScout();

    // Regression: the old replay cut this chat to its last 100k characters before the model
    // saw it. Native compaction must see every trace, in bounded requests.
    const first = await scout.send(
      chatId,
      context,
      "Sample more traces like the slowest one.",
    );
    const firstBody = await first.text();
    expect(first.status, firstBody).toBe(200);

    const compactRequests = scout.openai.requests.filter(isCompaction);
    expect(compactRequests.length).toBeGreaterThanOrEqual(2);
    const compactedEvidence = JSON.stringify(
      compactRequests.map((request) => request.input),
    );
    for (let index = 0; index < 16; index += 1) {
      expect(compactedEvidence).toContain(`span_${index}_29`);
    }
    // Each recovery step starts from the previous native checkpoint.
    expect(inputShape(compactRequests[1]!).slice(0, 2)).toEqual([
      "developer",
      "compaction",
    ]);
    expect(compactRequests[1]!.input[1]).toEqual({
      type: "compaction",
      id: "cmp_0",
      encrypted_content: "enc_window_0",
    });

    const streamRequest = scout.openai.requests.find(
      (request) => request.stream,
    )!;
    const lastCheckpoint = compactRequests.length - 1;
    expect(streamRequest.store).toBe(false);
    // The output reserve is enforced on every request, not only budgeted.
    expect(
      scout.openai.requests.map((request) => request.max_output_tokens),
    ).toEqual(
      scout.openai.requests.map(() => contextPolicy.outputReserveTokens),
    );
    expect(streamRequest.context_management).toEqual([
      { type: "compaction", compact_threshold: 40_000 },
    ]);
    expect(inputShape(streamRequest)).toEqual([
      "developer",
      "compaction",
      "user",
    ]);
    expect(streamRequest.input[1]).toMatchObject({
      id: `cmp_${lastCheckpoint}`,
    });
    // Checkpoints are generated with the conversation's own instructions and tools.
    for (const request of compactRequests) {
      expect(request.input[0]).toEqual(streamRequest.input[0]);
      expect(request.tools).toEqual(streamRequest.tools);
      expect(request.store).toBe(false);
    }
    expect(JSON.stringify(scout.openai.requests)).not.toContain(
      "item_reference",
    );

    const checkpoints = await compactions(chatId);
    expect(checkpoints.map((row) => row.status)).toEqual(
      compactRequests.map(() => "completed"),
    );
    expect(checkpoints.at(-1)).toMatchObject({
      coveredPosition: 31,
      coveredMessageId: "assistant_trace_15",
      provider: "openai.responses",
      modelId: "gpt-5",
    });

    // Originals stay intact for the transcript and evidence retrieval.
    const rows = await storedMessages(chatId);
    expect(rows).toHaveLength(34);
    expect(
      rows.slice(0, 32).map(({ id, role, parts }) => ({ id, role, parts })),
    ).toEqual(seeded.map(({ id, role, parts }) => ({ id, role, parts })));

    // Encrypted provider state never reaches the browser, live or on reload.
    expect(firstBody).not.toContain("enc_window");
    const loaded = await createGetChat({
      db,
      logger: createTestLogger() as never,
    })({ id: chatId }, context);
    expect(loaded.success).toBe(true);
    expect(JSON.stringify(loaded)).not.toMatch(
      /enc_window|providerMetadata|"custom"/,
    );

    // Compaction calls are billed with the answer.
    const [usage] = await db
      .select({ used: organizationUsage.chatCreditsUsed })
      .from(organizationUsage)
      .where(eq(organizationUsage.organizationId, context.organizationId));
    expect(usage!.used).toBe(
      sumChatUsage([
        ...compactRequests.map(() => ({
          inputTokens: 40_000,
          outputTokens: 1_000,
        })),
        { inputTokens: 2_000, outputTokens: 100 },
      ]).credits,
    );
    expect(await lease(chatId)).toBeUndefined();

    // Reload: a small follow-up replays the stored checkpoint plus everything after it.
    const before = scout.openai.requests.length;
    const second = await scout.send(chatId, context, "Which span regressed?");
    expect(second.status, await second.text()).toBe(200);
    const followUp = scout.openai.requests.slice(before);
    expect(followUp.filter(isCompaction)).toHaveLength(0);
    expect(inputShape(followUp[0]!)).toEqual([
      "developer",
      "compaction",
      "user",
      "assistant",
      "user",
    ]);

    // Growth past the threshold again compacts from the latest checkpoint.
    await insertMessages(
      chatId,
      Array.from({ length: 6 }, (_, index) => traceTurn(100 + index)).flat(),
    );
    const third = await scout.send(
      chatId,
      context,
      "Compare with the new traces.",
    );
    expect(third.status, await third.text()).toBe(200);
    const repeated = scout.openai.requests
      .slice(before + 1)
      .filter(isCompaction);
    expect(repeated).toHaveLength(1);
    expect(repeated[0]!.input[1]).toMatchObject({
      type: "compaction",
      id: `cmp_${lastCheckpoint}`,
    });
    expect((await compactions(chatId)).at(-1)).toMatchObject({
      status: "completed",
      coveredPosition: 47,
    });
  });

  test("failed and cancelled compaction never advance the boundary and release the chat", async () => {
    const { chatId, context } = await seedChat();
    await insertMessages(
      chatId,
      Array.from({ length: 10 }, (_, index) => traceTurn(index)).flat(),
    );

    const failing = createScout((request) =>
      isCompaction(request)
        ? Response.json(
            {
              error: {
                message: "upstream",
                type: "server_error",
                code: "server_error",
              },
            },
            { status: 500 },
          )
        : { output: [{ type: "message", id: "msg_unused", text: "unused" }] },
    );
    const failed = await failing.send(chatId, context, "Sample more.");
    expect(failed.status).toBe(502);
    expect(failing.openai.requests.some((request) => request.stream)).toBe(
      false,
    );

    const cancel = new AbortController();
    const cancelling = createScout(
      (_request, _index, signal) =>
        new Promise<never>((_, reject) => {
          signal?.addEventListener("abort", () => reject(signal.reason));
          cancel.abort();
        }),
    );
    const cancelled = await cancelling.send(
      chatId,
      { ...context, abortSignal: cancel.signal },
      "Sample more.",
    );
    expect(cancelled.status).toBe(499);

    expect(
      (await compactions(chatId)).map((row) => [
        row.status,
        row.error,
        row.messages,
      ]),
    ).toEqual([
      ["failed", "provider_or_persistence_failure", null],
      ["failed", "cancelled", null],
    ]);
    expect(await lease(chatId)).toBeUndefined();

    // A later run starts from the original history, not from a failed attempt.
    const scout = createScout();
    const recovered = await scout.send(chatId, context, "Try again.");
    expect(recovered.status, await recovered.text()).toBe(200);
    expect(
      JSON.stringify(scout.openai.requests.find(isCompaction)!.input),
    ).toContain("span_0_29");
  });

  test("one run owns a chat; a stale owner cannot persist after takeover", async () => {
    const { chatId, context } = await seedChat();
    const other = await seedChat();
    let unblock!: () => void;
    const gate = new Promise<void>((resolve) => (unblock = resolve));
    const blocked = createScout(async () => {
      await gate;
      return {
        output: [{ type: "message", id: "msg_stale", text: "Stale answer." }],
      };
    });

    const owner = await blocked.send(chatId, context, "First question.");
    expect(owner.status).toBe(200);
    const competing = await createScout().send(
      chatId,
      context,
      "Second question.",
    );
    expect(competing.status).toBe(409);
    expect(await competing.text()).toBe(
      "Scout is already responding in this chat.",
    );
    // Other chats are unaffected.
    const elsewhere = await createScout().send(
      other.chatId,
      other.context,
      "Independent question.",
    );
    expect(elsewhere.status, await elsewhere.text()).toBe(200);

    // The owner stalls past its lease and another run takes over.
    await db
      .update(chatRunLease)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(chatRunLease.chatId, chatId));
    const takeover = await claimChatRun(db, chatId, contextPolicy.leaseMs);
    expect(takeover).toBeTruthy();
    unblock();
    await owner.text();

    const rows = await storedMessages(chatId);
    expect(rows.map((row) => row.role)).toEqual(["user"]);
    expect(await lease(chatId)).toMatchObject({ runId: takeover });
  });

  test("a pending approval stays outside the covered prefix and executes with its signed input", async () => {
    const { chatId, context } = await seedChat();
    await insertMessages(
      chatId,
      Array.from({ length: 16 }, (_, index) => traceTurn(index)).flat(),
    );
    const approvalInput = {
      intent: "Resolve the checkout incident",
      id: "inc_checkout",
    };
    const resolved: string[] = [];
    const toolServices = {
      incidentService: {
        resolveIncident: async (id: string) => {
          resolved.push(id);
          return { success: true, data: { id } };
        },
      },
    };
    // Turn 1 runs with a large window, so the server signs an approval without compacting.
    const requesting = createScout(
      (request) =>
        request.input.at(-1)?.type === "function_call_output"
          ? { output: [{ type: "message", id: "msg_done", text: "Resolved." }] }
          : {
              output: [
                {
                  type: "function_call",
                  id: "fc_resolve",
                  call_id: "call_resolve",
                  name: "resolve_incident",
                  arguments: JSON.stringify(approvalInput),
                },
              ],
            },
      { policy: { ...contextPolicy, contextTokens: 2_000_000 }, toolServices },
    );
    const asked = await requesting.send(
      chatId,
      context,
      "Resolve the checkout incident.",
    );
    expect(asked.status, await asked.text()).toBe(200);
    const pending = (await storedMessages(chatId)).at(-1)!;
    const pendingPart = pending.parts.find(
      (part) => part.toolCallId === "call_resolve",
    ) as { approval: Record<string, unknown> };
    expect(pendingPart).toMatchObject({
      state: "approval-requested",
      input: approvalInput,
    });
    expect(await compactions(chatId)).toHaveLength(0);

    // Turn 2 (the approval) crosses the normal threshold: everything before the pending
    // message is covered natively; the signed call itself is replayed exactly and executes.
    const approving = createScout(
      (request) =>
        isCompaction(request)
          ? {
              output: [
                {
                  type: "compaction",
                  id: "cmp_approval",
                  encrypted_content: "enc_approval",
                },
              ],
            }
          : {
              output: [{ type: "message", id: "msg_done", text: "Resolved." }],
            },
      { toolServices },
    );
    const approved = await approving.stream(
      {
        id: chatId,
        message: {
          id: pending.id,
          role: "assistant",
          parts: pending.parts.map((part) =>
            part.toolCallId === "call_resolve"
              ? {
                  ...part,
                  state: "approval-responded",
                  approval: { ...pendingPart.approval, approved: true },
                }
              : part,
          ),
        },
      },
      context,
    );
    expect(approved.status, await approved.text()).toBe(200);

    const checkpoint = (await compactions(chatId)).at(-1);
    expect(checkpoint).toMatchObject({
      status: "completed",
      coveredPosition: pending.position - 1,
    });
    expect(resolved).toEqual(["inc_checkout"]);
    const streamRequest = approving.openai.requests.find(
      (request) => request.stream,
    )!;
    expect(inputShape(streamRequest)).toEqual([
      "developer",
      "compaction",
      "function_call",
      "function_call_output",
    ]);
    expect(streamRequest.input[2]).toMatchObject({ call_id: "call_resolve" });
    expect(JSON.parse(String(streamRequest.input[2]!.arguments))).toEqual(
      approvalInput,
    );
    const after = (await storedMessages(chatId)).at(-1)!;
    expect(after.id).toBe(pending.id);
    expect(
      after.parts.find((part) => part.toolCallId === "call_resolve"),
    ).toMatchObject({
      state: "output-available",
      input: approvalInput,
    });
  });

  test("only a cleanly finished run activates its mid-run compaction item", async () => {
    const outcomes = ["error", "abort", "clean"] as const;
    const replayed: Record<string, FakeRequest> = {};
    for (const outcome of outcomes) {
      const { chatId, context } = await seedChat();
      const abort = new AbortController();
      const firstRun = createScout(
        (request, _index, signal) => {
          if (request.input.at(-1)?.type !== "function_call_output") {
            return {
              output: [
                {
                  type: "compaction",
                  id: `cmp_${outcome}`,
                  encrypted_content: `enc_${outcome}`,
                },
                {
                  type: "function_call",
                  id: "fc_history",
                  call_id: "call_history",
                  name: "get_chat_history",
                  arguments: JSON.stringify({ intent: "Look back" }),
                },
              ],
            };
          }
          if (outcome === "clean")
            return {
              output: [{ type: "message", id: "msg_ok", text: "Done." }],
            };
          if (outcome === "abort")
            return new Promise<never>((_, reject) => {
              signal?.addEventListener("abort", () => reject(signal.reason));
              abort.abort();
            });
          const events = [
            {
              type: "response.created",
              response: { id: "resp_err", created_at: 1, model: "gpt-5" },
            },
            // Fails after partial output, so the SDK surfaces it instead of retrying.
            {
              type: "response.output_item.added",
              output_index: 0,
              item: { type: "message", id: "msg_partial" },
            },
            {
              type: "response.output_text.delta",
              item_id: "msg_partial",
              output_index: 0,
              delta: "Partial",
            },
            {
              type: "error",
              sequence_number: 1,
              code: "server_error",
              message: "stream failed",
            },
          ];
          return new Response(
            events
              .map((event) => `data: ${JSON.stringify(event)}\n\n`)
              .join(""),
            { headers: { "content-type": "text/event-stream" } },
          );
        },
        { policy: { ...contextPolicy, contextTokens: 2_000_000 } },
      );
      const first = await firstRun.send(
        chatId,
        { ...context, abortSignal: abort.signal },
        "First question.",
      );
      await first.text().catch(() => undefined);
      const assistant = (await storedMessages(chatId)).at(-1)!;
      expect(assistant.role).toBe("assistant");
      // The transcript keeps the evidence either way; only replay eligibility differs.
      expect(assistant.parts.some((part) => part.type === "custom")).toBe(true);
      expect(assistant.metadata?.nativeReplay ?? null).toBe(
        outcome === "clean" ? "openai.responses:gpt-5" : null,
      );

      const next = createScout(undefined, {
        policy: { ...contextPolicy, contextTokens: 2_000_000 },
      });
      const followUp = await next.send(chatId, context, "Follow up.");
      expect(followUp.status, await followUp.text()).toBe(200);
      replayed[outcome] = next.openai.requests.find(
        (request) => request.stream,
      )!;
    }

    for (const outcome of ["error", "abort"] as const) {
      expect(
        replayed[outcome]!.input.some((item) => item.type === "compaction"),
      ).toBe(false);
      expect(inputShape(replayed[outcome]!).slice(0, 3)).toEqual([
        "developer",
        "user",
        "function_call",
      ]);
      expect(replayed[outcome]!.input).toContainEqual(
        expect.objectContaining({
          type: "function_call_output",
          call_id: "call_history",
        }),
      );
    }
    expect(inputShape(replayed.clean!)).toEqual([
      "developer",
      "compaction",
      "function_call",
      "function_call_output",
      "assistant",
      "user",
    ]);
  });

  test("chat history evidence is read in bounded chunks and only from the authorized chat", async () => {
    const { chatId, context } = await seedChat();
    const other = await seedChat();
    await insertMessages(chatId, traceTurn(1));
    await insertMessages(other.chatId, traceTurn(2));
    const history = createChatHistoryTool(db, {
      chatId,
      organizationId: context.organizationId,
      appId: context.appId,
    });
    const run = (input: Record<string, unknown>) =>
      history.execute!(
        { intent: "Recover evidence", ...input } as never,
        { toolCallId: "call", messages: [] } as never,
      ) as unknown as Promise<{
        messages: Array<{ messageId: string }>;
        text: string;
        nextOffset: number | null;
      }>;

    const listed = await run({ query: "payment.authorize" });
    expect(listed.messages.map((item) => item.messageId)).toEqual([
      "assistant_trace_1",
    ]);

    // Listing reads one bounded page per call, newest first, with a cursor.
    await insertMessages(
      chatId,
      Array.from({ length: 25 }, (_, index) => ({
        id: `note_${index}`,
        role: "user" as const,
        parts: [{ type: "text", text: `Note ${index}` }],
      })),
    );
    const newest = (await run({})) as unknown as {
      messages: Array<{ messageId: string; position: number }>;
      nextBeforePosition: number | null;
    };
    expect(newest.messages).toHaveLength(20);
    expect(newest.messages[0]!.messageId).toBe("note_24");
    expect(newest.nextBeforePosition).toBe(newest.messages.at(-1)!.position);
    const older = (await run({
      beforePosition: newest.nextBeforePosition,
    })) as unknown as typeof newest;
    expect(older.messages.map((item) => item.messageId)).toEqual([
      "note_4",
      "note_3",
      "note_2",
      "note_1",
      "note_0",
      "assistant_trace_1",
      "user_trace_1",
    ]);
    expect(older.nextBeforePosition).toBeNull();

    let offset: number | null = 0;
    let text = "";
    while (offset !== null) {
      const chunk = await run({ messageId: "assistant_trace_1", offset });
      expect(chunk.text.length).toBeLessThanOrEqual(6_000);
      text += chunk.text;
      offset = chunk.nextOffset;
    }
    expect(text).toContain('"spanId":"span_1_29"');

    expect(await run({ messageId: "assistant_trace_2" })).toEqual({
      error: "Message not found in this conversation.",
    });
    const wrongScope = createChatHistoryTool(db, {
      chatId,
      organizationId: other.context.organizationId,
      appId: other.context.appId,
    });
    expect(
      await wrongScope.execute!(
        { intent: "Probe", query: "trace" } as never,
        { toolCallId: "call", messages: [] } as never,
      ),
    ).toEqual({ messages: [], nextBeforePosition: null });
  });
});
