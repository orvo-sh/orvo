import type { AgentService } from "$lib/server/services/agent";
import { getHostInputSchema } from "$lib/server/services/agent";
import type { AlertRuleService } from "$lib/server/services/alert-rule";
import type { AppService } from "$lib/server/services/app";
import type { DashboardService } from "$lib/server/services/dashboard";
import {
  dashboardIdInputSchema,
  dashboardPanelDataInputSchema,
} from "$lib/server/services/dashboard";
import type { DeploymentService } from "$lib/server/services/deployments";
import {
  deploymentComparisonWindowSchema,
  deploymentStatusSchema,
} from "$lib/server/services/deployments";
import type { HeartbeatService } from "$lib/server/services/heartbeat";
import type { IncidentService } from "$lib/server/services/incident";
import {
  incidentSourceTypeSchema,
  incidentStatusSchema,
} from "$lib/server/services/incident";
import type { LogsService } from "$lib/server/services/logs";
import { getLogsInputSchema } from "$lib/server/services/logs";
import type { MetricsService } from "$lib/server/services/metrics";
import { getMetricsExplorerInputSchema } from "$lib/server/services/metrics";
import { timeFilterSchema } from "$lib/server/services/shared/time-filter";
import type { TracesService } from "$lib/server/services/traces";
import { getTracesInputSchema } from "$lib/server/services/traces";
import {
  compactHeartbeat,
  compactIncident,
  compactToolOutput,
  compactValue,
} from "$lib/server/services/chat/tools/compact";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const defaultTime = { kind: "preset", preset: "last_hour" } as const;
const appIdSchema = z
  .string()
  .trim()
  .min(1)
  .optional()
  .describe("Target app ID. Omit only when the organization has one app.");
const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const jsonSafe = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as unknown;

const createToolResult = (
  toolName: string,
  value: { success: boolean; data?: unknown; error?: string },
) => {
  const compacted = jsonSafe(
    compactToolOutput(
      toolName,
      value.success
        ? { data: value.data }
        : { error: value.error ?? "The observability query failed." },
    ),
  );
  const structuredContent =
    compacted && typeof compacted === "object" && !Array.isArray(compacted)
      ? (compacted as Record<string, unknown>)
      : { data: compacted };
  const text = JSON.stringify(structuredContent);

  if (text.length > 80_000) {
    return {
      content: [
        {
          type: "text" as const,
          text: "The result is too large. Use narrower filters or a smaller limit.",
        },
      ],
      structuredContent: {
        error:
          "The result is too large. Use narrower filters or a smaller limit.",
      },
      isError: true,
    };
  }

  return {
    content: [{ type: "text" as const, text }],
    structuredContent,
    isError: !value.success,
  };
};

const createMcpServer = (
  dependencies: {
    agentService: AgentService;
    alertRuleService: AlertRuleService;
    appService: AppService;
    dashboardService: DashboardService;
    deploymentsService: DeploymentService;
    heartbeatService: HeartbeatService;
    incidentService: IncidentService;
    logsService: LogsService;
    metricsService: MetricsService;
    tracesService: TracesService;
  },
  context: { organizationId: string; userId: string },
) => {
  const server = new McpServer(
    { name: "orvo", version: "1.0.0" },
    {
      instructions:
        "Read Orvo observability data for one organization. Start with list_apps, then use app IDs to investigate logs, traces, metrics, incidents, deployments, hosts, dashboards, heartbeat monitors, and alert rules. Check list_deployments when a problem may follow a release. Prefer narrow time windows and follow trace IDs across signals.",
    },
  );

  const resolveApp = async (appId?: string) => {
    if (appId) {
      const hasAccess = await dependencies.appService.canAccessApp(
        { id: appId },
        { organizationId: context.organizationId, userId: context.userId },
      );
      if (!hasAccess) {
        return {
          success: false as const,
          error: "You do not have access to this app.",
        };
      }
      const result = await dependencies.appService.getApp(
        { id: appId },
        { organizationId: context.organizationId },
      );
      return result.success
        ? { success: true as const, app: result.data.app }
        : { success: false as const, error: result.error };
    }

    const result = await dependencies.appService.listApps(context);
    if (!result.success)
      return { success: false as const, error: result.error };
    if (result.data.apps.length === 1) {
      return { success: true as const, app: result.data.apps[0]! };
    }
    return {
      success: false as const,
      error:
        result.data.apps.length === 0
          ? "This organization has no apps."
          : "Choose an appId from list_apps.",
    };
  };

  const withApp = async <T>(
    appId: string | undefined,
    run: (app: { id: string; name: string }) => Promise<T>,
  ) => {
    const resolved = await resolveApp(appId);
    if (!resolved.success) {
      return createToolResult("app", { success: false, error: resolved.error });
    }
    return run(resolved.app);
  };

  server.registerTool(
    "list_apps",
    {
      title: "List apps",
      description:
        "List every app in the authorized organization. Call this first when choosing an app to investigate.",
      inputSchema: z.object({}),
      annotations: readOnlyAnnotations,
    },
    async () => {
      const result = await dependencies.appService.listApps(context);
      return createToolResult("list_apps", {
        ...result,
        ...(result.success
          ? {
              data: {
                apps: result.data.apps.map((app) => ({
                  id: app.id,
                  name: app.name,
                  createdAt: app.createdAt,
                })),
              },
            }
          : {}),
      });
    },
  );

  server.registerTool(
    "get_app_overview",
    {
      title: "Get app overview",
      description:
        "Summarize telemetry volume, open incidents, heartbeat health, and alert rules for an app.",
      inputSchema: z.object({
        appId: appIdSchema,
        time: timeFilterSchema.optional().default(defaultTime),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, time }) =>
      withApp(appId, async (app) => {
        const appContext = { appId: app.id };
        const [logs, traces, metrics, incidents, heartbeats, alerts] =
          await Promise.all([
            dependencies.logsService.getTotalLogs({ time }, appContext),
            dependencies.tracesService.getTotalTraces({ time }, appContext),
            dependencies.metricsService.getTotalMetrics({ time }, appContext),
            dependencies.incidentService.getOpenIncidents(
              { limit: 10 },
              appContext,
            ),
            dependencies.heartbeatService.listHeartbeatMonitors(appContext),
            dependencies.alertRuleService.getAlertRules(appContext),
          ]);
        const monitors = heartbeats.success ? heartbeats.data.monitors : [];
        const rules = alerts.success ? alerts.data.rules : [];

        return createToolResult("get_app_overview", {
          success: true,
          data: {
            app: { id: app.id, name: app.name },
            logs: logs.success ? logs.data : { error: logs.error },
            traces: traces.success ? traces.data : { error: traces.error },
            metrics: metrics.success ? metrics.data : { error: metrics.error },
            incidents: incidents.success
              ? incidents.data.incidents
                  .slice(0, 10)
                  .map((item) => compactIncident(item))
              : { error: incidents.error },
            heartbeats: heartbeats.success
              ? {
                  total: monitors.length,
                  attention: monitors
                    .filter(
                      (item) => item.status !== "healthy" || item.isPaused,
                    )
                    .slice(0, 10)
                    .map((item) => compactHeartbeat(item)),
                }
              : { error: heartbeats.error },
            alerts: alerts.success
              ? {
                  total: rules.length,
                  enabled: rules.filter((rule) => rule.isEnabled).length,
                  withOpenIncidents: rules.filter(
                    (rule) => rule.openIncidentCount > 0,
                  ).length,
                }
              : { error: alerts.error },
          },
        });
      }),
  );

  server.registerTool(
    "search_logs",
    {
      title: "Search logs",
      description:
        "Search logs by time, structured attributes, severity, service, and pagination.",
      inputSchema: getLogsInputSchema.extend({
        appId: appIdSchema,
        time: timeFilterSchema.optional().default(defaultTime),
        limit: z.number().int().min(1).max(25).default(20),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, ...input }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "search_logs",
          await dependencies.logsService.getLogs(input, { appId: app.id }),
        ),
      ),
  );

  server.registerTool(
    "get_log",
    {
      title: "Get log",
      description: "Load one log and its diagnostic attributes by log ID.",
      inputSchema: z.object({
        appId: appIdSchema,
        id: z.string().trim().min(1).max(255),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, id }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "get_log",
          await dependencies.logsService.getLogById({ id }, { appId: app.id }),
        ),
      ),
  );

  server.registerTool(
    "search_traces",
    {
      title: "Search traces",
      description:
        "Search traces by time, text, service, environment, status, duration, attributes, and pagination.",
      inputSchema: getTracesInputSchema.extend({
        appId: appIdSchema,
        time: timeFilterSchema.optional().default(defaultTime),
        limit: z.number().int().min(1).max(25).default(20),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, ...input }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "search_traces",
          await dependencies.tracesService.getTraces(input, { appId: app.id }),
        ),
      ),
  );

  server.registerTool(
    "get_trace",
    {
      title: "Get trace",
      description:
        "Load a trace by trace ID, prioritizing root, error, and slow spans while bounding very large traces.",
      inputSchema: z.object({
        appId: appIdSchema,
        id: z.string().trim().min(1).max(255),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, id }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "get_trace",
          await dependencies.tracesService.getTrace({ id }, { appId: app.id }),
        ),
      ),
  );

  server.registerTool(
    "get_service_graph",
    {
      title: "Get service graph",
      description:
        "Load the trace-derived service dependency graph for a time window.",
      inputSchema: z.object({
        appId: appIdSchema,
        time: timeFilterSchema.optional().default(defaultTime),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, time }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "get_service_graph",
          await dependencies.tracesService.getServiceGraph(
            { time },
            { appId: app.id },
          ),
        ),
      ),
  );

  server.registerTool(
    "query_metrics",
    {
      title: "Query metrics",
      description:
        "Discover metric names or query compact time series with aggregation and grouping.",
      inputSchema: getMetricsExplorerInputSchema
        .omit({ sampleLimit: true })
        .extend({
          appId: appIdSchema,
          time: timeFilterSchema.optional().default(defaultTime),
          bucketCount: z.number().int().min(10).max(60).default(30),
        }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, ...input }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "query_metrics",
          await dependencies.metricsService.getMetricsExplorer(
            { ...input, sampleLimit: 1 },
            { appId: app.id },
          ),
        ),
      ),
  );

  server.registerTool(
    "list_incidents",
    {
      title: "List incidents",
      description:
        "List incidents, optionally filtered by status, source, or entity.",
      inputSchema: z.object({
        appId: appIdSchema,
        status: incidentStatusSchema.default("all"),
        sourceType: incidentSourceTypeSchema.optional(),
        sourceId: z.string().trim().min(1).optional(),
        entityId: z.string().trim().min(1).optional(),
        limit: z.number().int().min(1).max(25).default(20),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, ...input }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "list_incidents",
          await dependencies.incidentService.listIncidents(input, {
            appId: app.id,
          }),
        ),
      ),
  );

  server.registerTool(
    "get_incident",
    {
      title: "Get incident",
      description: "Load one incident with its event and notification history.",
      inputSchema: z.object({
        appId: appIdSchema,
        id: z.string().trim().min(1),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, id }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "get_incident",
          await dependencies.incidentService.getIncidentDetail(id, {
            appId: app.id,
          }),
        ),
      ),
  );

  server.registerTool(
    "list_heartbeat_monitors",
    {
      title: "List heartbeat monitors",
      description: "List heartbeat monitors and their current health.",
      inputSchema: z.object({
        appId: appIdSchema,
        limit: z.number().int().min(1).max(25).default(20),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, limit }) =>
      withApp(appId, async (app) => {
        const result =
          await dependencies.heartbeatService.listHeartbeatMonitors({
            appId: app.id,
          });
        return createToolResult("list_heartbeat_monitors", {
          ...result,
          ...(result.success
            ? { data: { monitors: result.data.monitors.slice(0, limit) } }
            : {}),
        });
      }),
  );

  server.registerTool(
    "get_heartbeat_monitor",
    {
      title: "Get heartbeat monitor",
      description: "Load one heartbeat monitor and its configuration.",
      inputSchema: z.object({
        appId: appIdSchema,
        id: z.string().trim().min(1),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, id }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "get_heartbeat_monitor",
          await dependencies.heartbeatService.getHeartbeatMonitor(id, {
            appId: app.id,
          }),
        ),
      ),
  );

  server.registerTool(
    "get_heartbeat_check_in_history",
    {
      title: "Get heartbeat check-in history",
      description:
        "Read a heartbeat's latest thirty configured check-in intervals and its latest sixty actual check-ins. Includes received, pending, grace, and missed windows. This is a bounded history, not lifetime reliability.",
      inputSchema: z.object({
        appId: appIdSchema,
        id: z.string().trim().min(1),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, id }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "get_heartbeat_check_in_history",
          await dependencies.heartbeatService.getHeartbeatCheckInHistory(id, {
            appId: app.id,
          }),
        ),
      ),
  );

  server.registerTool(
    "list_alert_rules",
    {
      title: "List alert rules",
      description:
        "List alert rules with thresholds, enabled state, destinations, and open incident counts.",
      inputSchema: z.object({ appId: appIdSchema }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId }) =>
      withApp(appId, async (app) => {
        const result = await dependencies.alertRuleService.getAlertRules({
          appId: app.id,
        });
        return createToolResult("list_alert_rules", {
          ...result,
          ...(result.success
            ? {
                data: {
                  rules: result.data.rules.map((rule) =>
                    compactValue(rule, { maxDepth: 3, maxEntries: 20 }),
                  ),
                },
              }
            : {}),
        });
      }),
  );

  server.registerTool(
    "get_alert_rule",
    {
      title: "Get alert rule",
      description:
        "Load one alert rule, including its scope and notification destinations.",
      inputSchema: z.object({
        appId: appIdSchema,
        id: z.string().trim().min(1),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, id }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "get_alert_rule",
          await dependencies.alertRuleService.getAlertRule(id, {
            appId: app.id,
          }),
        ),
      ),
  );

  server.registerTool(
    "list_deployments",
    {
      title: "List deployments",
      description:
        "List recent deployments, optionally filtered by time, service, environment, or status. Use to check whether a release occurred near an anomaly, without treating timing alone as proof of causation.",
      inputSchema: z.object({
        appId: appIdSchema,
        time: timeFilterSchema
          .optional()
          .default({ kind: "preset", preset: "last_24_hours" }),
        service: z.string().trim().min(1).optional(),
        environment: z.string().trim().min(1).optional(),
        status: deploymentStatusSchema.optional(),
        limit: z.number().int().min(1).max(25).default(10),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, limit, ...input }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "list_deployments",
          await dependencies.deploymentsService.listDeployments(
            { ...input, page: 1, pageSize: limit },
            { appId: app.id },
          ),
        ),
      ),
  );

  server.registerTool(
    "get_deployment_impact",
    {
      title: "Get deployment impact",
      description:
        "Load one deployment's metadata, related incidents, and before/after error rate, latency, and throughput comparison.",
      inputSchema: z.object({
        appId: appIdSchema,
        id: z.string().trim().min(1),
        window: deploymentComparisonWindowSchema.optional().default("1h"),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, id, window }) =>
      withApp(appId, async (app) => {
        const [detail, comparison] = await Promise.all([
          dependencies.deploymentsService.getDeployment(
            { id },
            { appId: app.id },
          ),
          dependencies.deploymentsService.getDeploymentComparison(
            { id, window },
            { appId: app.id },
          ),
        ]);
        if (!detail.success) {
          return createToolResult("get_deployment_impact", detail);
        }
        return createToolResult("get_deployment_impact", {
          success: true,
          data: {
            deployment: detail.data.deployment,
            relatedIncidents: detail.data.relatedIncidents,
            comparison: comparison.success
              ? comparison.data
              : { error: comparison.error },
          },
        });
      }),
  );

  server.registerTool(
    "list_hosts",
    {
      title: "List hosts",
      description:
        "List hosts running the Orvo agent with their reporting status and current CPU, memory, disk, and load. Hosts that have never reported have status waiting.",
      inputSchema: z.object({
        appId: appIdSchema,
        limit: z.number().int().min(1).max(25).default(20),
      }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, limit }) =>
      withApp(appId, async (app) => {
        const [inventory, telemetry] = await Promise.all([
          dependencies.agentService.getHosts({ appId: app.id }),
          dependencies.agentService.getHostTelemetry({ appId: app.id }),
        ]);
        if (!inventory.success) {
          return createToolResult("list_hosts", inventory);
        }
        const telemetryByHost = new Map(
          telemetry.success
            ? telemetry.data.hosts.map((host) => [host.hostId, host])
            : [],
        );
        return createToolResult("list_hosts", {
          success: true,
          data: {
            total: inventory.data.hosts.length,
            hosts: inventory.data.hosts.slice(0, limit).map((host) => {
              const metrics = telemetryByHost.get(host.hostId);
              return {
                ...host,
                ...metrics,
                hostName: metrics?.hostName || host.hostName,
                environment:
                  host.environment || metrics?.environment || "production",
                operatingSystem:
                  metrics?.operatingSystem || host.operatingSystem,
                architecture: metrics?.architecture || host.architecture,
                status: !telemetry.success
                  ? "unknown"
                  : !metrics
                    ? "waiting"
                    : metrics.reporting
                      ? "reporting"
                      : "offline",
              };
            }),
            ...(telemetry.success ? {} : { telemetryError: telemetry.error }),
          },
        });
      }),
  );

  server.registerTool(
    "get_host",
    {
      title: "Get host",
      description:
        "Load one host by the id from list_hosts, with current usage, filesystems, and CPU, memory, disk, and load over time.",
      inputSchema: getHostInputSchema.extend({ appId: appIdSchema }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, ...input }) =>
      withApp(appId, async (app) => {
        const result = await dependencies.agentService.getHost(input, {
          appId: app.id,
        });
        if (!result.success) return createToolResult("get_host", result);
        const metrics = await result.data.metrics;
        return createToolResult("get_host", {
          success: true,
          data: {
            ...result.data,
            metrics: metrics.success ? metrics.data : { error: metrics.error },
          },
        });
      }),
  );

  server.registerTool(
    "list_dashboards",
    {
      title: "List dashboards",
      description: "List saved dashboards with their panel counts.",
      inputSchema: z.object({ appId: appIdSchema }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "list_dashboards",
          await dependencies.dashboardService.getDashboards({
            appId: app.id,
            userId: context.userId,
          }),
        ),
      ),
  );

  server.registerTool(
    "get_dashboard",
    {
      title: "Get dashboard",
      description:
        "Load one saved dashboard and its panel configurations. Pass a panel and the dashboard's timeRange to query_dashboard_panel to read its data.",
      inputSchema: dashboardIdInputSchema.extend({ appId: appIdSchema }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, id }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "get_dashboard",
          await dependencies.dashboardService.getDashboard(
            { id },
            { appId: app.id },
          ),
        ),
      ),
  );

  server.registerTool(
    "query_dashboard_panel",
    {
      title: "Query dashboard panel",
      description:
        "Query a panel's real data, using a panel from get_dashboard or one you write. Nothing is saved. Series values are evenly spaced from window.start by window.bucketSeconds. An empty result means no matching telemetry.",
      inputSchema: dashboardPanelDataInputSchema.extend({ appId: appIdSchema }),
      annotations: readOnlyAnnotations,
    },
    async ({ appId, ...input }) =>
      withApp(appId, async (app) =>
        createToolResult(
          "query_dashboard_panel",
          await dependencies.dashboardService.getPanelData(input, {
            appId: app.id,
          }),
        ),
      ),
  );

  return server;
};

export { createMcpServer };
