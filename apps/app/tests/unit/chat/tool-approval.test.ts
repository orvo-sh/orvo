import {
  createChatTools,
  requiresApproval,
} from "$lib/server/services/chat/tools";
import { expect, test } from "vitest";

test("every app tool that changes something needs approval", () => {
  const names = Object.keys(createChatTools({} as never, {} as never));
  expect(names.filter(requiresApproval).sort()).toEqual([
    "create_alert_rule",
    "create_heartbeat_monitor",
    "delete_alert_rule",
    "delete_heartbeat_monitor",
    "dismiss_incident",
    "regenerate_heartbeat_monitor_secret",
    "resolve_incident",
    "send_heartbeat_monitor_test_alert",
    "set_alert_rule_enabled",
    "toggle_heartbeat_monitor_paused",
    "update_alert_rule",
    "update_app",
    "update_heartbeat_monitor",
  ]);
  expect(requiresApproval("archive_dashboard")).toBe(true);
});
