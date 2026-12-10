import { describe, expect, it } from "vitest";
import { convertToModelMessages } from "ai";

import {
  compactMessagesForModel,
  compactToolOutput,
  createToolOutputBudget,
} from "$lib/server/services/chat/tools/compact";

describe("chat tool result compaction", () => {
  it("keeps log searches bounded and removes internal fields", () => {
    const output = compactToolOutput("search_logs", {
      data: {
        logs: Array.from({ length: 40 }, (_, index) => ({
          id: `log-${index}`,
          app_id: "internal-app",
          ingestion_key_id: "secret-key",
          timestamp: "2026-08-05T10:00:00.000Z",
          severity_text: "ERROR",
          service_name: "checkout",
          body: "x".repeat(5_000),
          log_attributes: Object.fromEntries(
            Array.from({ length: 100 }, (__, attributeIndex) => [
              `attribute-${attributeIndex}`,
              "y".repeat(1_000),
            ]),
          ),
        })),
        nextCursor: "next",
      },
    });
    const serialized = JSON.stringify(output);

    expect(serialized).not.toContain("internal-app");
    expect(serialized).not.toContain("secret-key");
    expect(serialized).not.toContain("attribute-0");
    expect(serialized.length).toBeLessThan(25_000);
    expect((output as { data: { logs: unknown[] } }).data.logs).toHaveLength(
      25,
    );
  });

  it("sanitizes oversized tool results already stored in chat history", () => {
    const messages = compactMessagesForModel([
      {
        id: "message-1",
        role: "assistant",
        metadata: { providerPayload: "x".repeat(20_000) },
        parts: [
          {
            type: "dynamic-tool",
            toolName: "search_logs",
            toolCallId: "call-1",
            state: "output-available",
            input: {},
            output: {
              data: {
                logs: [
                  {
                    id: "log-1",
                    app_id: "internal-app",
                    body: "x".repeat(10_000),
                    resource_attributes: {
                      secret: "y".repeat(10_000),
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    ]);
    const serialized = JSON.stringify(messages);

    expect(serialized).not.toContain("providerPayload");
    expect(serialized).not.toContain("internal-app");
    expect(serialized).not.toContain("resource_attributes");
    expect(serialized.length).toBeLessThan(2_000);
  });

  it("preserves signed approval responses for tool execution", async () => {
    const messages = compactMessagesForModel([
      {
        id: "assistant-approval",
        role: "assistant",
        parts: [
          {
            type: "dynamic-tool",
            toolName: "create_heartbeat_monitor",
            toolCallId: "call-1",
            state: "approval-responded",
            input: {
              intent: "Create five heartbeat monitors",
              monitors: [
                {
                  name: "Worker one",
                  expectedEverySeconds: 300,
                  graceSeconds: 60,
                  destinationIds: [],
                },
              ],
            },
            approval: {
              id: "approval-1",
              signature: "signed-input",
              approved: true,
            },
          },
        ],
      },
    ]);

    expect(messages[0]?.parts[0]).toEqual(
      expect.objectContaining({
        state: "approval-responded",
        approval: {
          id: "approval-1",
          signature: "signed-input",
          approved: true,
        },
      }),
    );
    expect(await convertToModelMessages(messages)).toContainEqual({
      role: "assistant",
      content: expect.arrayContaining([
        expect.objectContaining({
          type: "tool-call",
          toolCallId: "call-1",
          toolName: "create_heartbeat_monitor",
        }),
      ]),
    });
  });

  it("bounds history while preserving required OpenAI reasoning references", async () => {
    const messages = compactMessagesForModel([
      ...Array.from({ length: 45 }, (_, index) => ({
        id: `message-${index}`,
        role: "user" as const,
        parts: [{ type: "text" as const, text: `question ${index}` }],
      })),
      {
        id: "assistant-message",
        role: "assistant",
        parts: [
          {
            type: "reasoning",
            text: "private reasoning that should not be replayed",
            state: "done",
            providerMetadata: {
              openai: { itemId: "rs_reasoning" },
            },
          },
          {
            type: "text",
            text: "x".repeat(20_000),
            state: "done",
            providerMetadata: {
              openai: { itemId: "msg_response" },
            },
          },
        ],
      },
    ]);
    const serialized = JSON.stringify(messages);

    expect(messages).toHaveLength(40);
    expect(messages[0]?.id).toBe("message-6");
    expect(serialized).not.toContain("private reasoning");
    expect(messages.at(-1)?.parts[0]).toEqual({
      type: "reasoning",
      text: "",
      state: "done",
      providerMetadata: {
        openai: { itemId: "rs_reasoning" },
      },
    });
    expect(serialized).toContain("rs_reasoning");
    expect(serialized).toContain("msg_response");
    expect(serialized).not.toContain("question 5");
    expect(serialized.length).toBeLessThan(16_000);
    expect(await convertToModelMessages(messages)).toContainEqual({
      role: "assistant",
      content: expect.arrayContaining([
        {
          type: "reasoning",
          text: "",
          providerOptions: {
            openai: { itemId: "rs_reasoning" },
          },
        },
      ]),
    });
  });

  it("keeps the replayed model context inside a fixed character budget", () => {
    const messages = compactMessagesForModel(
      Array.from({ length: 40 }, (_, index) => ({
        id: `message-${index}`,
        role: "user" as const,
        parts: [{ type: "text" as const, text: "x".repeat(10_000) }],
      })),
    );

    expect(messages.at(-1)?.id).toBe("message-39");
    expect(messages.length).toBeLessThan(12);
    expect(JSON.stringify(messages).length).toBeLessThanOrEqual(100_000);
  });

  it("caps cumulative output across a multi-tool turn", () => {
    const withinBudget = createToolOutputBudget(100);

    expect(withinBudget({ data: "x".repeat(40) })).toEqual({
      data: "x".repeat(40),
    });
    expect(withinBudget({ data: "y".repeat(60) })).toEqual({
      error:
        "Tool output budget reached. Use narrower filters or answer from the evidence already collected.",
    });
  });

  it("preserves heartbeat check-in URLs and destination IDs", () => {
    const created = compactToolOutput("create_heartbeat_monitor", {
      data: {
        monitors: [
          {
            id: "hbmt_1",
            name: "PostgreSQL daily full backup",
            secretUrl: "https://ingest.orvo.sh/v1/heartbeats/secret-1",
          },
        ],
      },
    });
    const listed = compactToolOutput("list_heartbeat_monitors", {
      data: {
        monitors: [
          {
            id: "hbmt_1",
            name: "PostgreSQL daily full backup",
            url: "https://ingest.orvo.sh/v1/heartbeats/secret-1",
            destinationIds: ["dst_1"],
          },
        ],
      },
    });
    const loaded = compactToolOutput("get_heartbeat_monitor", {
      data: {
        monitor: {
          id: "hbmt_1",
          name: "PostgreSQL daily full backup",
          secretUrl: "https://ingest.orvo.sh/v1/heartbeats/secret-1",
          destinationIds: ["dst_1"],
        },
      },
    });

    expect(created).toEqual({
      data: {
        monitors: [
          {
            id: "hbmt_1",
            name: "PostgreSQL daily full backup",
            checkInUrl: "https://ingest.orvo.sh/v1/heartbeats/secret-1",
          },
        ],
      },
    });
    expect(JSON.stringify({ listed, loaded })).toContain(
      "https://ingest.orvo.sh/v1/heartbeats/secret-1",
    );
    expect(JSON.stringify({ listed, loaded })).toContain("dst_1");
    expect(JSON.stringify({ created, listed, loaded })).not.toContain(
      "[omitted]",
    );
  });
});
