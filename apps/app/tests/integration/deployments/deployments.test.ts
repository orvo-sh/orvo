import { createCanAccessApp } from "$lib/server/services/app/methods/can-access-app";
import { DeploymentService } from "$lib/server/services/deployments";
import { LogsService } from "$lib/server/services/logs";
import { TracesService } from "$lib/server/services/traces";
import { getDb, getDbClient, type DB } from "@repo/db";
import { deployment, member, memberAppAccess, user } from "@repo/db/schema";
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
import { buildSpan, insertSpans } from "../../helpers/traces-fixtures";

let pgContainer: Awaited<ReturnType<typeof startPostgresContainer>>;
let chContainer: Awaited<ReturnType<typeof startClickHouseContainer>>;
let db: DB;
let clickhouse: ReturnType<typeof getClickHouseTestClient>;
let service: DeploymentService;
let organizationId: string;
let appId: string;
let otherAppId: string;
let deployTime: Date;
const releaseSha = "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c";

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

  service = new DeploymentService(db, clickhouse, createTestLogger() as never);

  organizationId = (await createOrganization(db)).id;
  const otherOrgId = (await createOrganization(db)).id;
  appId = (await createApp(db, { organizationId })).id;
  otherAppId = (await createApp(db, { organizationId: otherOrgId })).id;

  await db.insert(user).values([
    { id: "usr_all", name: "All", email: "all@deployments.test" },
    { id: "usr_limited", name: "Limited", email: "limited@deployments.test" },
  ]);
  await db.insert(member).values([
    {
      id: "mem_all",
      organizationId,
      userId: "usr_all",
      role: "member",
      createdAt: new Date(),
      appAccessMode: "all",
    },
    {
      id: "mem_limited",
      organizationId,
      userId: "usr_limited",
      role: "member",
      createdAt: new Date(),
      appAccessMode: "selected",
    },
  ]);

  deployTime = new Date(Date.now() - 2 * 60 * 60 * 1000);

  await db.insert(deployment).values([
    {
      id: "dep_target",
      appId,
      idempotencyKey: "explicit:1",
      service: "checkout-api",
      environment: "production",
      version: "v2.14.3",
      commitSha: releaseSha,
      commitMessage: "feat: tighten pool timeout",
      repositoryUrl: "https://github.com/acme/checkout",
      author: "Alex Rivera",
      status: "success",
      deployedAt: deployTime,
    },
    {
      id: "dep_failed",
      appId,
      idempotencyKey: "explicit:2",
      service: "payments-api",
      environment: "staging",
      version: "v1.2.0",
      status: "failed",
      deployedAt: new Date(deployTime.getTime() - 2 * 60 * 60 * 1000),
    },
    {
      id: "dep_other_org",
      appId: otherAppId,
      idempotencyKey: "explicit:3",
      service: "checkout-api",
      environment: "production",
      version: "v9.9.9",
      status: "success",
      deployedAt: deployTime,
    },
  ]);

  // Seed SERVER spans (kind = 2) before and after deployTime
  const buildServerSpan = ({
    id,
    startTime,
    durationNs,
    statusCode,
  }: {
    id: string;
    startTime: Date;
    durationNs: number;
    statusCode: number;
  }) => ({
    ...buildSpan({
      appId,
      traceId: `trace_${id}`,
      spanId: `span_${id}`,
      name: "POST /v1/checkout",
      startTime,
      service: "checkout-api",
    }),
    deployment_environment: "",
    resource_attributes: {
      "deployment.environment.name": "production",
      "service.version": releaseSha,
    },
    kind: 2,
    status_code: statusCode,
    duration_ns: durationNs,
  });

  await insertSpans(clickhouse, [
    {
      ...buildServerSpan({
        id: "staging",
        startTime: new Date(deployTime.getTime() + 20 * 60 * 1000),
        durationNs: 900_000_000,
        statusCode: 2,
      }),
      resource_attributes: { "deployment.environment.name": "staging" },
    },
    buildServerSpan({
      id: "b1",
      startTime: new Date(deployTime.getTime() - 40 * 60 * 1000),
      durationNs: 100_000_000,
      statusCode: 1,
    }),
    buildServerSpan({
      id: "b2",
      startTime: new Date(deployTime.getTime() - 20 * 60 * 1000),
      durationNs: 100_000_000,
      statusCode: 1,
    }),
    buildServerSpan({
      id: "a1",
      startTime: new Date(deployTime.getTime() + 15 * 60 * 1000),
      durationNs: 400_000_000,
      statusCode: 2,
    }),
    {
      ...buildServerSpan({
        id: "other_version",
        startTime: new Date(deployTime.getTime() + 25 * 60 * 1000),
        durationNs: 100_000_000,
        statusCode: 1,
      }),
      kind: 1,
      resource_attributes: {
        "deployment.environment.name": "production",
        "deployment.version": "v2.14.2",
      },
    },
    buildServerSpan({
      id: "a2",
      startTime: new Date(deployTime.getTime() + 30 * 60 * 1000),
      durationNs: 200_000_000,
      statusCode: 1,
    }),
  ]);
});

afterAll(async () => {
  await Promise.all([
    pgContainer
      ? getDbClient(pgContainer.getConnectionUri())
          .end()
          .then(() => stopPostgresContainer(pgContainer))
      : Promise.resolve(),
    chContainer ? stopClickHouseContainer(chContainer) : Promise.resolve(),
  ]);
});

test("lists, filters, and enforces tenant & app-access isolation for deployments", async () => {
  const canAccess = createCanAccessApp({ db });
  expect(
    await canAccess({ id: appId }, { organizationId, userId: "usr_all" }),
  ).toBe(true);
  expect(
    await canAccess({ id: appId }, { organizationId, userId: "usr_limited" }),
  ).toBe(false);
  expect(
    await canAccess({ id: otherAppId }, { organizationId, userId: "usr_all" }),
  ).toBe(false);

  await db.insert(memberAppAccess).values({ memberId: "mem_limited", appId });
  expect(
    await canAccess({ id: appId }, { organizationId, userId: "usr_limited" }),
  ).toBe(true);

  const listAll = await service.listDeployments({}, { appId });
  expect(listAll.success).toBe(true);
  if (!listAll.success) return;
  expect(listAll.data.total).toBe(2);
  expect(listAll.data.statusCounts).toMatchObject({
    all: 2,
    success: 1,
    failed: 1,
  });

  const filtered = await service.listDeployments(
    { service: "checkout-api", environment: "production", status: "success" },
    { appId },
  );
  expect(filtered.success).toBe(true);
  if (!filtered.success) return;
  expect(filtered.data.deployments).toHaveLength(1);
  expect(filtered.data.deployments[0].id).toBe("dep_target");

  const crossTenantRead = await service.getDeployment(
    { id: "dep_other_org" },
    { appId },
  );
  expect(crossTenantRead).toMatchObject({
    success: false,
    error: "Deployment not found.",
  });
});

test("compares stored environments and scopes telemetry links to the selected release", async () => {
  const nextDeployTime = new Date(deployTime.getTime() + 45 * 60 * 1000);
  await db.insert(deployment).values([
    {
      id: "dep_next_failed",
      appId,
      idempotencyKey: "explicit:4",
      service: "checkout-api",
      environment: "production",
      version: "v2.14.4",
      status: "failed",
      deployedAt: new Date(deployTime.getTime() + 10 * 60 * 1000),
    },
    {
      id: "dep_next_success",
      appId,
      idempotencyKey: "explicit:5",
      service: "checkout-api",
      environment: "production",
      version: "v2.14.5",
      status: "success",
      deployedAt: nextDeployTime,
    },
  ]);
  const comparison = await service.getDeploymentComparison(
    { id: "dep_target", window: "1h" },
    { appId },
  );
  expect(comparison.success).toBe(true);
  if (!comparison.success) return;

  expect(comparison.data.matchedEnvironment).toBe(true);
  expect(comparison.data.explore).toEqual({
    endAtUtc: new Date(nextDeployTime.getTime() - 1).toISOString(),
    logVersionFilter: null,
    traceVersionFilter: {
      attribute: "resource.service.version",
      value: releaseSha,
    },
  });
  expect(comparison.data.beforePoints).toBe(2);
  expect(comparison.data.afterPoints).toBe(2);
  expect(comparison.data.errorRate.before).toBe(0);
  expect(comparison.data.errorRate.after).toBeCloseTo(50, 1);
  expect(comparison.data.latencyMs.p95Before).toBeCloseTo(100, 0);
  expect(comparison.data.latencyMs.p95After).toBeGreaterThan(300);

  const time = {
    kind: "range" as const,
    start: comparison.data.afterStartAtUtc,
    end: comparison.data.explore.endAtUtc,
  };
  await insertLogs(
    clickhouse,
    ["production", "staging"].map((environment) =>
      buildLog({
        app_id: appId,
        timestamp: new Date(
          deployTime.getTime() + 15 * 60 * 1000,
        ).toISOString(),
        service_name: "checkout-api",
        deployment_environment: "",
        resource_attributes: { "deployment.environment.name": environment },
      }),
    ),
  );

  await insertLogs(
    clickhouse,
    buildLog({
      app_id: appId,
      timestamp: nextDeployTime.toISOString(),
      service_name: "checkout-api",
      body: "Next release's first log",
      deployment_environment: "",
      resource_attributes: { "deployment.environment.name": "production" },
    }),
  );

  const logger = createTestLogger() as never;
  const [traces, logs] = await Promise.all([
    new TracesService(clickhouse, logger).getTraces(
      {
        time,
        conditions: [
          { attribute: "service.name", operator: "eq", value: "checkout-api" },
          {
            attribute: "deployment.environment",
            operator: "eq",
            value: "production",
          },
          {
            attribute: "resource.service.version",
            operator: "eq",
            value: releaseSha,
          },
        ],
      },
      { appId },
    ),
    new LogsService(clickhouse, logger).getLogs(
      {
        time,
        activeFilters: [
          { attribute: "service", operator: "eq", value: "checkout-api" },
          { attribute: "environment", operator: "eq", value: "production" },
        ],
      },
      { appId },
    ),
  ]);
  expect(traces).toMatchObject({
    success: true,
    data: {
      traces: [
        { trace_id: "trace_a2", deployment_environments: ["production"] },
        { trace_id: "trace_a1", deployment_environments: ["production"] },
      ],
    },
  });
  expect(logs).toMatchObject({
    success: true,
    data: { logs: [{ deployment_environment: "production" }] },
  });

  await insertLogs(
    clickhouse,
    buildLog({
      app_id: appId,
      timestamp: new Date(deployTime.getTime() + 10 * 60 * 1000).toISOString(),
      service_name: "checkout-api",
      deployment_environment: "",
      resource_attributes: {
        "deployment.environment.name": "production",
        "deployment.version": "v2.14.3",
      },
    }),
  );
  const tagged = await service.getDeploymentComparison(
    { id: "dep_target", window: "1h" },
    { appId },
  );
  expect(tagged).toMatchObject({
    success: true,
    data: {
      explore: {
        logVersionFilter: {
          attribute: "resource.deployment.version",
          value: "v2.14.3",
        },
        traceVersionFilter: {
          attribute: "resource.service.version",
          value: releaseSha,
        },
      },
    },
  });

  const recent = await service.getRecentDeployments(
    {
      before: new Date(deployTime.getTime() + 5 * 60 * 1000),
      windowMinutes: 120,
      services: ["checkout-api"],
    },
    { appId },
  );
  expect(recent.success).toBe(true);
  if (!recent.success) return;
  expect(recent.data.matchedService).toBe(true);
  expect(recent.data.deployments[0]?.id).toBe("dep_target");
});
