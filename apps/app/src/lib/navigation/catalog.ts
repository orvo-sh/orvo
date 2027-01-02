import type { Capabilities } from "$lib/server/capabilities";

const navigationPages = [
  {
    path: "home",
    label: "Home",
    aliases: [
      "home",
      "overview",
      "app overview",
      "scout",
      "chat",
      "scout chats",
    ],
  },
  { path: "dashboards", label: "Dashboards", aliases: ["dashboard"] },
  { path: "logs", label: "Logs", aliases: ["log explorer"] },
  { path: "traces", label: "Traces", aliases: ["trace explorer", "spans"] },
  {
    path: "service-map",
    label: "Service map",
    aliases: ["services", "dependencies", "topology"],
  },
  { path: "metrics", label: "Metrics", aliases: ["metric explorer"] },
  { path: "hosts", label: "Hosts", aliases: ["servers", "agents"] },
  { path: "alerts", label: "Alert rules", aliases: ["alerts", "monitors"] },
  { path: "alerts/new", label: "New alert", aliases: ["new alert rule"] },
  {
    path: "heartbeats",
    label: "Heartbeats",
    aliases: ["heartbeat monitors", "cron monitors"],
  },
  {
    path: "uptime",
    label: "Uptime",
    aliases: ["uptime monitors", "website monitors", "url checks"],
  },
  {
    path: "status-pages",
    label: "Status pages",
    aliases: ["public status page", "status page"],
  },
  {
    path: "deployments",
    label: "Deployments",
    aliases: ["releases", "deploys", "rollouts", "release history"],
  },
  { path: "incidents", label: "Incidents", aliases: [] },
  {
    path: "settings",
    label: "App settings",
    aliases: ["settings", "general settings", "app general"],
  },
  {
    path: "settings/ingest-keys",
    label: "Ingestion keys",
    aliases: [
      "ingest keys",
      "ingestion key",
      "otlp keys",
      "api keys",
      "telemetry keys",
    ],
  },
  {
    path: "settings/notification-destinations",
    label: "Notification destinations",
    aliases: ["webhooks", "notification channels", "alert destinations"],
  },
  {
    path: "settings/organization/general",
    label: "Organization settings",
    aliases: ["organization general", "org settings"],
  },
  {
    path: "settings/organization/members",
    label: "Members",
    aliases: ["team", "organization members", "invitations", "invite"],
  },
  {
    path: "settings/billing",
    label: "Billing & usage",
    aliases: ["billing", "usage", "scout credits", "plan", "subscription"],
  },
  {
    path: "settings/features",
    label: "Features",
    aliases: ["self-hosted features", "email setup", "environment variables"],
  },
  {
    path: "settings/integrations/mcp",
    label: "MCP",
    aliases: ["mcp tokens", "mcp integration"],
  },
  {
    path: "settings/integrations/slack",
    label: "Scout for Slack",
    aliases: ["slack", "slack integration"],
  },
  {
    path: "settings/account/profile",
    label: "Profile",
    aliases: ["account", "my profile", "account settings"],
  },
] as const;

/** Pages that exist only when the deployment has the capability behind them. */
const pageCapabilities: Partial<
  Record<(typeof navigationPages)[number]["path"], keyof Capabilities>
> = {
  uptime: "uptime",
  "status-pages": "statusPages",
  "settings/billing": "billing",
  "settings/integrations/slack": "slack",
};

const getNavigationPages = ({
  capabilities,
  deployment,
}: Pick<App.PageData, "capabilities" | "deployment">) =>
  navigationPages.filter(({ path }) => {
    if (path === "settings/features") return deployment.selfHosted;
    const capability = pageCapabilities[path];
    return !capability || capabilities[capability];
  });

const scoutSuggestions = [
  "Logs from last week",
  "Production errors since yesterday",
  "Checkout logs from the last hour",
  "Logs containing ‘connection refused’ today",
  "Show checkout traces from the last 30 minutes",
  "Show the slowest traces from this morning",
  "Open the latest trace",
  "Open the latest deployment",
  "Failed production deployments this week",
  "Open the Checkout dashboard",
  "Take me to notification destinations",
  "Where do I manage ingestion keys?",
] as const;

const rankNavigationMatch = (term: string, labels: readonly string[]) => {
  const query = term.toLowerCase().trim();
  const words = query.split(/\s+/);

  return Math.max(
    0,
    ...labels.map((label, index) => {
      const text = label.toLowerCase();
      if (text === query) return index === 0 ? 100 : 95;
      if (text.startsWith(query)) return 80;
      if (text.includes(query)) return 70;
      if (words.every((word) => text.includes(word))) return 60;
      if (!query.includes(" ") && query.length >= 3) {
        let matched = 0;
        for (const character of text) {
          if (character === query[matched]) matched++;
        }
        if (matched === query.length) return 35;
      }
      return 0;
    }),
  );
};

export {
  getNavigationPages,
  navigationPages,
  rankNavigationMatch,
  scoutSuggestions,
};
