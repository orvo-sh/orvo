import { expect, test, vi } from "vitest";
import { z } from "zod";
import type { UIMessage } from "ai";
import { createNextActionsTool } from "$lib/server/services/chat/tools/next-actions";
import { createChatTools } from "$lib/server/services/chat/tools";
import { compactToolOutput } from "$lib/server/services/chat/tools/compact";

const context = {
  kind: "heartbeat" as const,
  resourceId: "heartbeat-1",
  label: "Daily backup",
};
const suggestions = [
  {
    label: "Review this job’s grace period.",
    prompt:
      "Review this heartbeat's grace period against recent check-ins before changing it.",
  },
];
const message = (): UIMessage => ({
  id: "assistant-1",
  role: "assistant",
  metadata: { finishReason: "stop" },
  parts: [
    {
      type: "dynamic-tool",
      toolName: "suggest_next_actions",
      toolCallId: "call-1",
      state: "output-available",
      input: { suggestions },
      output: { context, suggestions },
    },
  ],
});

test("next-action tool binds suggestions to the server's page context", async () => {
  const nextActions = createNextActionsTool(context);
  const output = await nextActions.execute!(
    { suggestions },
    { toolCallId: "call-1", messages: [], context: {} },
  );
  expect(output).toEqual({ context, suggestions });
});

test("Scout can read history and reuse enabled app destinations without exposing credentials", async () => {
  const getHeartbeatCheckInHistory = vi.fn(async () => ({
    success: true,
    data: {
      history: {
        buckets: [
          { count: 3, status: "healthy", startAt: "2026-11-19T12:00:00.000Z" },
        ],
      },
    },
  }));
  const listNotificationDestinations = vi.fn(async () => ({
    success: true,
    data: {
      destinations: [
        {
          id: "dest-1",
          name: "Ops",
          kind: "webhook",
          isEnabled: true,
          webhookUrl: "private-url",
          headers: [{ value: "private-key" }],
        },
      ],
    },
  }));
  const tools = createChatTools(
    {
      heartbeatService: { getHeartbeatCheckInHistory },
      notificationDestinationService: { listNotificationDestinations },
    } as never,
    { appId: "app-1", organizationId: "org-1", userId: "user-1" },
  );
  const options = { toolCallId: "call-1", messages: [], context: {} };
  const history = await tools.get_heartbeat_check_in_history.execute!(
    { id: "heartbeat-1", intent: "Review check-ins" },
    options,
  );
  expect(JSON.stringify(history)).toContain('"count":3');
  expect(getHeartbeatCheckInHistory).toHaveBeenCalledWith(
    "heartbeat-1",
    expect.objectContaining({ appId: "app-1" }),
  );
  const destinations = await tools.list_notification_destinations.execute!(
    { intent: "Find existing destinations" },
    options,
  );
  expect(JSON.stringify(destinations)).toContain("dest-1");
  expect(JSON.stringify(destinations)).not.toContain("private");
  expect(
    JSON.stringify(
      compactToolOutput("get_heartbeat_check_in_history", history),
    ),
  ).toContain('"status":"healthy"');
});

test("renaming a heartbeat preserves its interval, grace, and notifications", async () => {
  const updateHeartbeatMonitor = vi.fn(async () => ({
    success: true,
    data: undefined,
  }));
  const getHeartbeatMonitor = vi.fn(async () => ({
    success: true,
    data: {
      monitor: {
        name: "Old backup",
        expectedEverySeconds: 300,
        graceSeconds: 60,
        destinationIds: ["ops-email"],
      },
    },
  }));
  const tools = createChatTools(
    {
      heartbeatService: { getHeartbeatMonitor, updateHeartbeatMonitor },
    } as never,
    { appId: "app-1", organizationId: "org-1", userId: "user-1" },
  );
  const input = (tools.update_heartbeat_monitor.inputSchema as z.ZodType).parse(
    { id: "heartbeat-1", intent: "Rename the backup", name: "Nightly backup" },
  );
  expect(input).not.toHaveProperty("destinationIds");
  const options = { toolCallId: "update-1", messages: [], context: {} };
  await tools.update_heartbeat_monitor.execute!(
    input as { id: string; intent: string; name: string },
    options,
  );
  expect(updateHeartbeatMonitor).toHaveBeenLastCalledWith(
    {
      id: "heartbeat-1",
      name: "Nightly backup",
      expectedEverySeconds: 300,
      graceSeconds: 60,
      destinationIds: ["ops-email"],
    },
    expect.objectContaining({ appId: "app-1", userId: "user-1" }),
  );
  await tools.update_heartbeat_monitor.execute!(
    {
      id: "heartbeat-1",
      intent: "Add the Ops webhook",
      destinationIds: ["ops-email", "ops-webhook"],
    },
    options,
  );
  expect(updateHeartbeatMonitor).toHaveBeenLastCalledWith(
    {
      id: "heartbeat-1",
      name: "Old backup",
      expectedEverySeconds: 300,
      graceSeconds: 60,
      destinationIds: ["ops-email", "ops-webhook"],
    },
    expect.objectContaining({ appId: "app-1" }),
  );
});
