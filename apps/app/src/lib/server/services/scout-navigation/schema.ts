import { timeFilterPresets } from "$lib/core/time-filter";
import { navigationPages } from "$lib/navigation/catalog";
import { z } from "zod";

const resolveScoutNavigationSchema = z.object({
  currentHref: z.string().max(8000).optional(),
  text: z.string().trim().min(1).max(120),
  timeZone: z
    .string()
    .max(80)
    .refine((timeZone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone });
        return true;
      } catch {
        return false;
      }
    }),
});

const completeScoutNavigationSchema = z.object({
  id: z.string().regex(/^nav_[a-z0-9]+$/),
  href: z.string().max(8000),
});

const scoutPages = navigationPages;

const scoutRecordRoutes = [
  { path: "alerts", route: "alerts/[rule_id]", strategy: "search" },
  { path: "chat", route: "chat/[chat_id]", strategy: "search" },
  {
    path: "dashboards",
    route: "dashboards/[dashboard_id]",
    strategy: "dashboard",
  },
  {
    path: "deployments",
    route: "deployments/[deployment_id]",
    strategy: "deployment",
  },
  {
    path: "heartbeats",
    route: "heartbeats/[heartbeat_monitor_id]",
    strategy: "search",
  },
  { path: "hosts", route: "hosts/[host_id]", strategy: "search" },
  { path: "incidents", route: "incidents/[incident_id]", strategy: "search" },
  { path: "metrics", route: "metrics/[metric_name]", strategy: "search" },
  { path: "traces", route: "traces/[trace_id]", strategy: "trace" },
  { path: "uptime", route: "uptime/[uptime_monitor_id]", strategy: "search" },
  {
    path: "status-pages",
    route: "status-pages/[status_page_id]",
    strategy: "search",
  },
] as const;

const deploymentSearchBaseAttributes = [
  { key: "service", type: "string", availableOperators: ["eq"] as const },
  { key: "environment", type: "string", availableOperators: ["eq"] as const },
  { key: "status", type: "enum", availableOperators: ["eq"] as const },
] as const;

const navigationOutputSchema = z.object({
  destination: z.enum(scoutPages.map(({ path }) => path)).nullable(),
  selection: z.enum(["page", "named", "latest", "current"]),
  name: z.string().nullable(),
  period: z.enum([
    "none",
    "custom",
    "last_week",
    "yesterday",
    "since_yesterday",
    "this_morning",
    ...timeFilterPresets,
  ]),
  start: z.string().nullable(),
  end: z.string().nullable(),
  filters: z.array(
    z.object({
      attribute: z.string(),
      operator: z.enum([
        "eq",
        "neq",
        "contains",
        "not_contains",
        "gt",
        "gte",
        "lt",
        "lte",
      ]),
      value: z.string(),
    }),
  ),
  sort: z.enum([
    "default",
    "duration_desc",
    "duration_asc",
    "newest",
    "oldest",
  ]),
  clarification: z.string().nullable(),
});

export {
  completeScoutNavigationSchema,
  deploymentSearchBaseAttributes,
  navigationOutputSchema,
  scoutPages,
  scoutRecordRoutes,
  resolveScoutNavigationSchema,
};
