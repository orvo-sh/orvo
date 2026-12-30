import { env } from "$env/dynamic/public";
import { init, track } from "@repo/analytics";

const initAppAnalytics = () => {
  if (env.PUBLIC_POSTHOG_ENABLED !== "true") return;
  init({
    projectToken: env.PUBLIC_POSTHOG_PROJECT_TOKEN ?? "",
    host: env.PUBLIC_POSTHOG_HOST ?? "",
  });
};
const appAnalytics = {
  checkoutStarted: () => track("checkout_started", "billing"),
  appCreated: () => track("app_created", "onboarding"),
  ingestSetupCopied: (mode: "endpoint" | "key" | "install" | "snippet") =>
    track("ingest_setup_copied", "onboarding", { mode }),
  inviteAccepted: () => track("invite_accepted", "onboarding"),
  logToTraceOpened: () => track("log_to_trace_opened", "app"),
  dashboardSaved: (
    origin: "manual" | "template" | "scout" | "duplicate" | "unknown",
  ) =>
    track("dashboard_saved", "app", {
      origin: ["manual", "template", "scout", "duplicate"].includes(origin)
        ? origin
        : "unknown",
    }),
  alertRuleEnabled: () => track("alert_rule_enabled", "app"),
  heartbeatMonitorCreated: () => track("heartbeat_monitor_created", "app"),
  scoutCompleted: (surface: "chat" | "navigation") =>
    track("scout_completed", "app", { surface }),
  slackConnected: () =>
    track("integration_connected", "app", { provider: "slack" }),
};

export { appAnalytics, initAppAnalytics };
