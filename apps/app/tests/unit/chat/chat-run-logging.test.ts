import { createStreamChat } from "$lib/server/services/chat/methods/stream-chat";
import { streamText, toUIMessageStream } from "ai";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  streamText: vi.fn(),
  toUIMessageStream: vi.fn(
    () => new ReadableStream({ start: (controller) => controller.close() }),
  ),
  createUIMessageStreamResponse: vi.fn(() => new Response()),
}));
vi.mock("$lib/server/services/chat/run-lease", () => ({
  claimChatRun: vi.fn(async () => "chatrun_1"),
  renewChatRun: vi.fn(async () => true),
  releaseChatRun: vi.fn(async () => undefined),
  assertChatRunOwner: vi.fn(async () => undefined),
}));

const createHarness = async () => {
  const info = vi.fn();
  const error = vi.fn();
  const child = vi.fn(() => ({ info, error }));
  const persist = vi.fn().mockResolvedValue(undefined);
  const recordUsage = vi.fn().mockResolvedValue({ success: true });
  const stream = createStreamChat({
    db: {
      query: {
        chat: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: "chat_1", title: "Existing chat" }),
        },
      },
      select: () => ({
        from: () => ({ where: () => ({ orderBy: async () => [] }) }),
      }),
      insert: () => ({ values: async () => undefined }),
      // The first transaction writes the incoming message under the run lease; the
      // second persists the answer.
      transaction: async () => persist(),
    } as never,
    logger: { child, info, error } as never,
    model: "test-model",
    chatUsageService: {
      startRun: async () => ({
        success: true,
        data: { id: "run_test", creditLimit: 1000 },
      }),
      finishRun: async () => undefined,
      canStart: async () => ({ success: true }),
      recordUsage,
    } as never,
    toolServices: {} as never,
    toolApprovalSecret: "test-secret",
    cdnBaseUrl: "https://files.example.com/",
    contextPolicy: {
      contextTokens: 272_000,
      outputReserveTokens: 32_000,
      compactAtRatio: 0.75,
      leaseMs: 60_000,
      maxRunMs: 900_000,
    },
  });
  vi.mocked(streamText).mockReturnValue({
    stream: new ReadableStream(),
    usage: Promise.resolve({
      inputTokens: 30,
      outputTokens: 10,
      totalTokens: 40,
    }),
  } as never);
  const response = await stream(
    {
      id: "chat_1",
      message: {
        id: "message_1",
        role: "user",
        parts: [{ type: "text", text: "Private prompt" }],
      },
    },
    { organizationId: "org_1", appId: "app_1", userId: "user_1" },
  );
  expect(response.status).toBe(200);
  const generation = vi.mocked(streamText).mock.calls[0]![0];
  const ui = vi.mocked(toUIMessageStream).mock.calls[0]![0];
  return { info, error, child, persist, generation, ui, recordUsage };
};

beforeEach(() => vi.clearAllMocks());

describe("chat run logging", () => {
  test("summarizes all model steps after persistence without recording content", async () => {
    const { info, child, generation, ui, persist } = await createHarness();
    for (let stepNumber = 0; stepNumber < 2; stepNumber += 1) {
      await generation.onStepEnd!({
        callId: "call_1",
        stepNumber,
        model: { provider: "test", modelId: "test-model" },
        response: {},
        performance: { responseTimeMs: 1 },
        finishReason: "stop",
        usage: { inputTokens: 15, outputTokens: 5 },
        toolCalls: [
          { toolName: "get_logs", input: { query: "Private query" } },
        ],
      } as never);
    }
    expect(info).not.toHaveBeenCalled();
    await ui.onEnd!({
      messages: [],
      isAborted: false,
      finishReason: "stop",
    } as never);
    expect(persist).toHaveBeenCalledTimes(2);
    expect(info).toHaveBeenCalledExactlyOnceWith(
      "streamChat: chat run ended",
      expect.objectContaining({
        outcome: "completed",
        stepCount: 2,
        toolCallCount: 2,
        inputTokens: 30,
        outputTokens: 10,
        totalTokens: 40,
        durationMs: expect.any(Number),
      }),
    );
    expect(child).toHaveBeenCalledWith(
      "ChatRun",
      expect.objectContaining({
        chatId: "chat_1",
        model: "test-model",
        surface: "web",
      }),
    );
    expect(JSON.stringify(info.mock.calls)).not.toContain("Private");
  });

  test("settles reported usage once on cancellation even if both end callbacks run", async () => {
    const { generation, ui, recordUsage } = await createHarness();
    const step = {
      callId: "call_1",
      stepNumber: 0,
      model: { provider: "test", modelId: "test-model" },
      response: {},
      performance: { responseTimeMs: 1 },
      finishReason: "tool-calls",
      usage: {
        inputTokens: 2_000,
        outputTokens: 600,
        outputTokenDetails: { reasoningTokens: 500 },
      },
      toolCalls: [],
    } as never;
    await generation.onStepEnd!(step);
    await generation.onStepEnd!(step);
    await generation.onAbort!({ steps: [step] } as never);
    await ui.onEnd!({ messages: [], isAborted: true } as never);
    expect(recordUsage).toHaveBeenCalledExactlyOnceWith(
      [expect.objectContaining({ inputTokens: 2_000, outputTokens: 600 })],
      { organizationId: "org_1" },
    );
  });

  test("a failed persistence transaction produces a failed outcome", async () => {
    const { info, error, ui, persist } = await createHarness();
    persist.mockRejectedValueOnce(new Error("Commit failed"));
    await ui.onEnd!({ messages: [], isAborted: false } as never);
    expect(info.mock.calls[0]![1]).toMatchObject({ outcome: "failed" });
    expect(error).toHaveBeenCalledOnce();
  });
});
