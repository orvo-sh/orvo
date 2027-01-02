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

  it("keeps the largest dashboard, panel, and host results whole enough to use and under the MCP limit", () => {
    const panels = Array.from({ length: 100 }, (_, index) => ({
      id: `panel-${index}`,
      title: "t".repeat(120),
      visualization: "text",
      metricName: "m".repeat(255),
      text: "x".repeat(10_000),
    }));
    const dashboard = compactToolOutput("get_dashboard", {
      data: { dashboard: { id: "dashboard", panels } },
    }) as {
      data: {
        dashboard: {
          panels: unknown[];
          panelCount: number;
          omittedPanels: number;
        };
      };
    };
    expect(JSON.stringify(dashboard).length).toBeLessThan(80_000);
    expect(dashboard.data.dashboard.panelCount).toBe(100);
    expect(
      dashboard.data.dashboard.panels.length +
        dashboard.data.dashboard.omittedPanels,
    ).toBe(100);

    const start = Date.parse("2027-01-01T00:00:00.000Z");
    const time = (index: number) =>
      new Date(start + index * 60_000).toISOString();
    const panelData = compactToolOutput("query_dashboard_panel", {
      data: {
        startAt: time(0),
        endAt: time(60),
        series: Array.from({ length: 8 }, (_, index) => ({
          name: `${index}`.repeat(255),
          value: 1 / 3,
          previousValue: null,
          buckets: Array.from({ length: 60 }, (__, bucket) => ({
            time: time(bucket),
            value: bucket / 7,
          })),
        })),
        logs: [],
      },
    }) as { data: { window: unknown; series: { values: number[] }[] } };
    expect(JSON.stringify(panelData).length).toBeLessThan(80_000);
    expect(panelData.data.window).toEqual({
      start: time(0),
      end: time(60),
      bucketSeconds: 60,
    });
    expect(panelData.data.series).toHaveLength(8);
    expect(panelData.data.series[7]!.values[59]).toBe(59 / 7);

    const panelLogs = compactToolOutput("query_dashboard_panel", {
      data: {
        series: [],
        logs: Array.from({ length: 50 }, () => ({
          time: time(0),
          service: "checkout",
          severity: "ERROR",
          message: '"'.repeat(50_000),
        })),
      },
    }) as { data: { logs: unknown[] } };
    expect(JSON.stringify(panelLogs).length).toBeLessThan(80_000);
    expect(panelLogs.data.logs).toHaveLength(50);

    const host = compactToolOutput("get_host", {
      data: {
        host: { id: "host" },
        time: "7d",
        metrics: {
          series: Array.from({ length: 85 }, (_, index) => ({
            timestamp: time(index),
            cpuUtilization: index / 7,
            memoryUtilization: index / 7,
            diskUsedBytes: 123_456_789_012,
            load1m: index / 7,
          })),
        },
      },
    }) as { data: { metrics: { series: unknown[] } } };
    expect(JSON.stringify(host).length).toBeLessThan(80_000);
    expect(host.data.metrics.series[84]).toMatchObject({
      cpuUtilization: 84 / 7,
    });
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
