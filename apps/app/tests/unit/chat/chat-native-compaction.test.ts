import {
  buildModelWindow,
  createScoutContextPolicy,
  nativeCompactThreshold,
  generateNativeCompaction,
  scoutProviderOptions,
  trimToLatestNativeCompaction,
} from "$lib/server/services/chat/compaction";
import {
  generateText,
  readUIMessageStream,
  stepCountIs,
  streamText,
  tool,
  toUIMessageStream,
  type ModelMessage,
  type UIMessage,
} from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createFakeOpenAI } from "../../helpers/openai-responses";

const tools = {
  get_trace: tool({
    description: "Read one trace.",
    inputSchema: z.object({ traceId: z.string() }),
    execute: async ({ traceId }) => ({ traceId, spans: 3 }),
  }),
};

const history: UIMessage[] = [
  {
    id: "m1",
    role: "user",
    parts: [{ type: "text", text: "Why is checkout slow?" }],
  },
  {
    id: "m2",
    role: "assistant",
    parts: [
      {
        type: "reasoning",
        text: "",
        providerMetadata: {
          openai: {
            itemId: "rs_1",
            reasoningEncryptedContent: "enc_reasoning",
          },
        },
      },
      {
        type: "reasoning",
        text: "",
        // Pre-store:false history has only a server-side reference; it cannot be replayed.
        providerMetadata: { openai: { itemId: "rs_stale" } },
      },
      {
        type: "tool-get_trace",
        toolCallId: "call_1",
        state: "output-available",
        input: { traceId: "trace_1" },
        output: { traceId: "trace_1", spans: 3 },
        callProviderMetadata: { openai: { itemId: "fc_1" } },
      },
      {
        type: "text",
        text: "The payment span dominates.",
        providerMetadata: { openai: { itemId: "msg_1" } },
      },
    ],
  },
];

const allInputTypes = (input: Array<Record<string, unknown>>) =>
  input.map((item) => item.type ?? item.role);

describe("native Scout compaction over the real OpenAI provider", () => {
  it("generates a checkpoint statelessly and replays the stored window intact", async () => {
    const openai = createFakeOpenAI((_request, index) =>
      index === 0
        ? {
            output: [
              {
                type: "compaction",
                id: "cmp_1",
                encrypted_content: "enc_window",
              },
            ],
            usage: { input_tokens: 900, output_tokens: 40 },
          }
        : {
            output: [{ type: "message", id: "msg_2", text: "Sampling more." }],
          },
    );
    const model = openai.model();
    const window = await buildModelWindow({
      checkpoint: undefined,
      messages: history,
      model,
      tools,
    });

    const compaction = await generateNativeCompaction({
      model,
      system: "You are Scout.",
      tools,
      messages: window,
    });

    const compactRequest = openai.requests[0]!;
    expect(compactRequest.store).toBe(false);
    expect(compactRequest.include).toContain("reasoning.encrypted_content");
    expect(compactRequest.tools?.map((item) => item.name)).toEqual([
      "get_trace",
    ]);
    expect(compactRequest.input.at(-1)).toEqual({ type: "compaction_trigger" });
    expect(compactRequest.input).toContainEqual(
      expect.objectContaining({
        type: "reasoning",
        id: "rs_1",
        encrypted_content: "enc_reasoning",
      }),
    );
    expect(JSON.stringify(compactRequest.input)).not.toContain("rs_stale");
    const call = compactRequest.input.find(
      (item) => item.type === "function_call",
    );
    const output = compactRequest.input.find(
      (item) => item.type === "function_call_output",
    );
    expect(call).toMatchObject({ call_id: "call_1", name: "get_trace" });
    expect(output).toMatchObject({ call_id: "call_1" });
    expect(compaction.usage).toMatchObject({
      inputTokens: 900,
      outputTokens: 40,
    });

    // Simulate the jsonb roundtrip of the durable checkpoint.
    const stored = JSON.parse(
      JSON.stringify(compaction.messages),
    ) as ModelMessage[];
    const replay = await buildModelWindow({
      checkpoint: stored,
      messages: [
        {
          id: "m3",
          role: "user",
          parts: [{ type: "text", text: "Sample more." }],
        },
      ],
      model,
      tools,
    });
    await generateText({
      model,
      system: "You are Scout.",
      tools,
      messages: replay,
      providerOptions: scoutProviderOptions,
    });

    const replayRequest = openai.requests[1]!;
    expect(replayRequest.store).toBe(false);
    expect(allInputTypes(replayRequest.input)).toEqual([
      "developer",
      "compaction",
      "user",
    ]);
    expect(replayRequest.input[1]).toEqual({
      type: "compaction",
      id: "cmp_1",
      encrypted_content: "enc_window",
    });
    expect(JSON.stringify(openai.requests)).not.toContain("item_reference");
  });

  it("carries a mid-run compaction forward without losing the tool pair", async () => {
    const openai = createFakeOpenAI((_request, index) =>
      index === 0
        ? {
            output: [
              {
                type: "compaction",
                id: "cmp_run",
                encrypted_content: "enc_run",
              },
              {
                type: "function_call",
                id: "fc_2",
                call_id: "call_2",
                name: "get_trace",
                arguments: JSON.stringify({ traceId: "trace_2" }),
              },
            ],
          }
        : {
            output: [
              { type: "message", id: "msg_3", text: "Trace 2 confirms it." },
            ],
          },
    );
    const model = openai.model();
    const result = streamText({
      model,
      system: "You are Scout.",
      tools,
      messages: await buildModelWindow({
        checkpoint: undefined,
        messages: history,
        model,
        tools,
      }),
      providerOptions: {
        openai: {
          ...scoutProviderOptions.openai,
          contextManagement: [{ type: "compaction", compactThreshold: 1_000 }],
        },
      },
      prepareStep: ({ messages }) => {
        const trimmed = trimToLatestNativeCompaction(messages);
        return trimmed ? { messages: trimmed } : undefined;
      },
      stopWhen: stepCountIs(3),
    });
    let assistant: UIMessage | undefined;
    for await (const message of readUIMessageStream({
      stream: toUIMessageStream({ stream: result.stream }),
    }))
      assistant = message;

    expect(openai.requests[0]!.context_management).toEqual([
      { type: "compaction", compact_threshold: 1_000 },
    ]);
    const second = openai.requests[1]!;
    expect(allInputTypes(second.input)).toEqual([
      "developer",
      "compaction",
      "function_call",
      "function_call_output",
    ]);
    expect(second.input[3]).toMatchObject({ call_id: "call_2" });

    // The next turn replays from the persisted mid-run item, not from the original history.
    const next = await buildModelWindow({
      checkpoint: undefined,
      messages: [
        ...history,
        // As persisted by a run that ended cleanly (see streamChat onEnd).
        {
          ...assistant!,
          metadata: { nativeReplay: `${model.provider}:${model.modelId}` },
        },
        { id: "m4", role: "user", parts: [{ type: "text", text: "And now?" }] },
      ],
      model,
      tools,
    });
    await generateText({
      model,
      messages: next,
      providerOptions: scoutProviderOptions,
    });
    expect(allInputTypes(openai.requests[2]!.input)).toEqual([
      "compaction",
      "function_call",
      "function_call_output",
      "assistant",
      "user",
    ]);
  });

  it("accepts only a context budget whose output reserve leaves room for input", () => {
    const policy = createScoutContextPolicy({
      contextTokens: 128_000,
      outputReserveTokens: 32_000,
    });
    expect(nativeCompactThreshold(policy)).toBe(96_000);
    for (const invalid of [
      { contextTokens: 128_000, outputReserveTokens: 0 },
      { contextTokens: 128_000, outputReserveTokens: 128_000 },
      { contextTokens: 128_000, outputReserveTokens: 96_000 },
      { contextTokens: Number("not-a-number"), outputReserveTokens: 32_000 },
      { contextTokens: 128_000.5, outputReserveTokens: 32_000 },
    ]) {
      expect(() => createScoutContextPolicy(invalid)).toThrow(
        "Invalid Scout context budget",
      );
    }
  });
});
