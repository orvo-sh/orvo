import { env } from "$env/dynamic/public";
import { init, orvoAnalytics, track } from "@repo/analytics";

const initAppAnalytics = () => {
  if (env.PUBLIC_UMAMI_ENABLED !== "true") return;
  init({
    scriptUrl: env.PUBLIC_UMAMI_SCRIPT_URL || orvoAnalytics.scriptUrl,
    websiteId: env.PUBLIC_UMAMI_APP_WEBSITE_ID || orvoAnalytics.websiteId,
  });
};
const appAnalytics = {
  checkoutStarted: () => track("checkout_started", "billing"),
  appCreated: () => track("app_created", "onboarding"),
  ingestSetupCopied: (mode: "endpoint" | "key" | "install" | "snippet") =>
    track("ingest_setup_copied", "onboarding", { mode }),
  inviteAccepted: () => track("invite_accepted", "onboarding"),
  logToTraceOpened: () => track("log_to_trace_opened", "app"),
  dashboardSaved: (origin: "manual" | "template" | "scout" | "duplicate" | "unknown") =>
    track("dashboard_saved", "app", {
      origin: ["manual", "template", "scout", "duplicate"].includes(origin)
        ? origin
        : "unknown",
    }),
  alertRuleEnabled: () => track("alert_rule_enabled", "app"),
  heartbeatMonitorCreated: () => track("heartbeat_monitor_created", "app"),
  scoutCompleted: (surface: "chat" | "navigation") =>
    track("scout_completed", "app", { surface }),
  slackConnected: () => track("integration_connected", "app", { provider: "slack" }),
};

export { appAnalytics, initAppAnalytics };
