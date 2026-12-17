import { describe, expect, it } from "vitest";
import { convertToModelMessages } from "ai";

import { prepareMessagesForModel } from "$lib/server/services/chat/compaction";
import {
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

  it("replays signed approval responses exactly for tool execution", async () => {
    const { messages } = prepareMessagesForModel(
      [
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
      ],
      "openai.responses:gpt-5",
    );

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
