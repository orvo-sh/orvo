import { dashboardPanelDataInputSchema } from "$lib/server/services/dashboard";
import type { DashboardPanel } from "$lib/dashboards/schema";
import { AgentService } from "$lib/server/services/agent";
import { AlertRuleService } from "$lib/server/services/alert-rule";
import { AppService } from "$lib/server/services/app";
import { DashboardService } from "$lib/server/services/dashboard";
import { DeploymentService } from "$lib/server/services/deployments";
import { HeartbeatService } from "$lib/server/services/heartbeat";
import { IncidentService } from "$lib/server/services/incident";
import { IngestionKeyService } from "$lib/server/services/ingestion-key";
import { LogsService } from "$lib/server/services/logs";
import { McpService } from "$lib/server/services/mcp";
import { MetricsService } from "$lib/server/services/metrics";
import { TracesService } from "$lib/server/services/traces";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { getDb, getDbClient, type DB } from "@repo/db";
import {
  agentInstallation,
  dashboard,
  deployment,
  heartbeatMonitor,
  ingestionKey,
  member,
  user,
} from "@repo/db/schema";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp, createOrganization } from "../../helpers/app-fixtures";
import {
  applyClickHouseMigrations,
  getClickHouseTestClient,
  startClickHouseContainer,
  stopClickHouseContainer,
} from "../../helpers/clickhouse";
import { createTestLogger } from "../../helpers/logger";
import { buildLog, insertLogs } from "../../helpers/logs-fixtures";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";

let pgContainer: Awaited<ReturnType<typeof startPostgresContainer>>;
let chContainer: Awaited<ReturnType<typeof startClickHouseContainer>>;
let db: DB;
let clickhouse: ReturnType<typeof getClickHouseTestClient>;
let handler: ReturnType<typeof createMcpHandler>;
let appId: string;
let otherAppId: string;

const panel: DashboardPanel = {
  id: "panel",
  title: "Log volume",
  visualization: "time_series",
  x: 0,
  y: 0,
  w: 12,
  h: 6,
  source: "logs",
  measure: "count",
  aggregation: "avg",
  metricName: "",
  service: "",
  environment: "",
  groupBy: "service",
  unit: "auto",
  text: "",
};

const rpc = async (method: string, params: Record<string, unknown> = {}) => {
  const response = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const text = await response.text();
  const event = text.split("\n").find((line) => line.startsWith("data: {"));
  const message = JSON.parse(event?.slice("data: ".length) ?? text);
  if (!message.result) throw new Error(text);
  return message.result;
};
const call = (name: string, args: Record<string, unknown>) =>
  rpc("tools/call", { name, arguments: args });

// Every id exists in both apps, so a missing app check would return data.
const seedApp = async (id: string, prefix: string) => {
  await db.insert(ingestionKey).values(
    ["live", "silent"].map((name) => ({
      id: `${prefix}_key_${name}`,
      appId: id,
      name,
      key: `${prefix}_secret_${name}`,
    })),
  );
  await db.insert(agentInstallation).values(
    ["live", "silent"].map((name) => ({
      id: `${prefix}_${name}`,
      appId: id,
      ingestionKeyId: `${prefix}_key_${name}`,
      hostId: `host_${name}`,
      hostName: `${prefix}-${name}`,
      operatingSystem: "linux",
      architecture: "amd64",
      agentVersion: "0.0.1",
    })),
  );
  await db.insert(dashboard).values({
    id: `${prefix}_dashboard`,
    appId: id,
    name: `${prefix} dashboard`,
    panels: [panel],
  });
  await db.insert(deployment).values({
    id: `${prefix}_deployment`,
    appId: id,
    idempotencyKey: "explicit:1",
    service: "checkout",
    environment: "production",
    version: `${prefix}-v1`,
    status: "success",
    deployedAt: new Date(Date.now() - 2 * 60 * 60_000),
  });
  await db.insert(heartbeatMonitor).values({
    id: `${prefix}_heartbeat`,
    appId: id,
    name: `${prefix} heartbeat`,
    token: `${prefix}_token`,
    expectedEverySeconds: 300,
    graceSeconds: 60,
  });
};

beforeAll(async () => {
  [pgContainer, chContainer] = await Promise.all([
    startPostgresContainer(),
    startClickHouseContainer(),
  ]);
  db = getDb(pgContainer.getConnectionUri());
  clickhouse = getClickHouseTestClient(chContainer);
  await Promise.all([
    applyPostgresMigrations(db),
    applyClickHouseMigrations(clickhouse),
  ]);

  const organizationId = (await createOrganization(db)).id;
  const otherOrganizationId = (await createOrganization(db)).id;
  appId = (await createApp(db, { organizationId })).id;
  otherAppId = (await createApp(db, { organizationId: otherOrganizationId }))
    .id;
  await db
    .insert(user)
    .values({ id: "usr_mcp", name: "MCP", email: "mcp@tools.test" });
  await db.insert(member).values({
    id: "mem_mcp",
    organizationId,
    userId: "usr_mcp",
    role: "member",
    createdAt: new Date(),
    appAccessMode: "all",
  });
  await seedApp(appId, "own");
  await seedApp(otherAppId, "other");

  const now = Date.now();
  const clickhouseTime = (time: number) =>
    new Date(time).toISOString().replace("T", " ").replace("Z", "");
  await clickhouse.insert({
    table: "metrics_raw",
    format: "JSONEachRow",
    values: [
      {
        id: "cpu",
        app_id: appId,
        ingestion_key_id: "own_key_live",
        entity_kind: "host",
        host_id: "host_live",
        host_name: "own-live",
        host_arch: "amd64",
        os_type: "linux",
        deployment_environment: "production",
        metric_name: "system.cpu.utilization",
        metric_type: "gauge",
        metric_unit: "1",
        attributes: { state: "idle" },
        resource_attributes: { "orvo.agent.version": "0.0.1" },
        value_double: 0.75,
        value_int: null,
        time: clickhouseTime(now - 1_000),
        received_at: clickhouseTime(now),
        expires_at: clickhouseTime(now + 86_400_000),
      },
    ],
  });
  await insertLogs(clickhouse, [
    buildLog({ app_id: appId, service_name: "checkout" }),
  ]);

  const logger = createTestLogger() as never;
  const ingestionKeyService = new IngestionKeyService(db, logger);
  const alertRuleService = new AlertRuleService(db, logger, clickhouse);
  const incidentService = new IncidentService(db, logger);
  const service = new McpService({
    agentService: new AgentService(
      db,
      clickhouse,
      logger,
      ingestionKeyService,
      {
        appBaseUrl: "http://localhost:5173",
        selfHosted: false,
        ingestBaseUrl: "http://localhost",
      },
    ),
    alertRuleService,
    appService: new AppService({
      db,
      logger,
      ingestionKeyService,
      alertRuleService,
      clickhouse,
    }),
    dashboardService: new DashboardService(db, clickhouse, logger),
    deploymentsService: new DeploymentService(db, clickhouse, logger),
    heartbeatService: new HeartbeatService(
      db,
      clickhouse,
      logger,
      incidentService,
      {
        appBaseUrl: "http://localhost",
        ingestBaseUrl: "http://localhost",
        subscriptionRequired: false,
      },
    ),
    incidentService,
    logsService: new LogsService(clickhouse, logger),
    metricsService: new MetricsService(clickhouse, logger),
    tracesService: new TracesService(clickhouse, logger),
  });
  handler = createMcpHandler(
    () => service.createServer({ organizationId, userId: "usr_mcp" }),
    { legacy: "stateless", responseMode: "auto" },
  );
});

afterAll(async () => {
  if (pgContainer) {
    await getDbClient(pgContainer.getConnectionUri()).end();
    await stopPostgresContainer(pgContainer);
  }
  if (chContainer) await stopClickHouseContainer(chContainer, clickhouse);
});

test("lists exactly the 22 tools, all read-only", async () => {
  const { tools } = (await rpc("tools/list")) as {
    tools: { name: string; annotations: Record<string, boolean> }[];
  };
  expect(tools.map((tool) => tool.name).sort()).toEqual([
    "get_alert_rule",
    "get_app_overview",
    "get_dashboard",
    "get_deployment_impact",
    "get_heartbeat_check_in_history",
    "get_heartbeat_monitor",
    "get_host",
    "get_incident",
    "get_log",
    "get_service_graph",
    "get_trace",
    "list_alert_rules",
    "list_apps",
    "list_dashboards",
    "list_deployments",
    "list_heartbeat_monitors",
    "list_hosts",
    "list_incidents",
    "query_dashboard_panel",
    "query_metrics",
    "search_logs",
    "search_traces",
  ]);
  for (const tool of tools) {
    expect(tool.annotations, tool.name).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
  }
});

test.each([
  ["list_deployments", {}],
  ["get_deployment_impact", { id: "deployment" }],
  ["get_heartbeat_check_in_history", { id: "heartbeat" }],
  ["list_hosts", {}],
  ["get_host", { id: "live" }],
  ["list_dashboards", {}],
  ["get_dashboard", { id: "dashboard" }],
  ["query_dashboard_panel", { panel, timeRange: "last_hour" }],
])(
  "%s reads the user's app and refuses another organization's",
  async (name, input) => {
    const args = (prefix: string) =>
      "id" in input ? { id: `${prefix}_${input.id}` } : input;

    const allowed = await call(name, { appId, ...args("own") });
    expect(allowed.isError, JSON.stringify(allowed)).toBeFalsy();

    const refused = await call(name, {
      appId: otherAppId,
      ...args("other"),
    });
    expect(refused).toMatchObject({
      isError: true,
      structuredContent: { error: "You do not have access to this app." },
    });

    // A granted app must not be a way to reach another app's record.
    if ("id" in input) {
      const crossed = await call(name, { appId, ...args("other") });
      expect(crossed.isError).toBe(true);
    }
  },
);

test("hosts include ones that never reported, and host detail resolves its metrics", async () => {
  const list = await call("list_hosts", { appId });
  expect(list.structuredContent.data).toMatchObject({
    total: 2,
    hosts: [
      { id: "own_live", status: "reporting", cpuUtilization: 25 },
      { id: "own_silent", status: "waiting" },
    ],
  });

  const detail = await call("get_host", { appId, id: "own_live" });
  expect(detail.structuredContent.data).toMatchObject({
    host: { id: "own_live" },
    time: "1h",
    metrics: {
      reporting: true,
      cpuUtilization: 25,
      series: [expect.objectContaining({ cpuUtilization: 25 })],
    },
  });
});

test("a panel read from a dashboard can be queried unchanged", async () => {
  const saved = await call("get_dashboard", { appId, id: "own_dashboard" });
  const { panels, timeRange } = saved.structuredContent.data.dashboard;
  const input = dashboardPanelDataInputSchema.parse({
    panel: panels[0],
    timeRange,
  });
  const queried = await call("query_dashboard_panel", { appId, ...input });
  const { series, window } = queried.structuredContent.data;
  expect(window.bucketSeconds).toBe(60);
  expect(series).toHaveLength(1);
  expect(series[0]).toMatchObject({ name: "checkout", value: 1 });
  expect(series[0].values).toHaveLength(60);
  expect(
    series[0].values.reduce((sum: number, value: number) => sum + value, 0),
  ).toBe(1);
});
