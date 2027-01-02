import { recordError } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { DB } from "@repo/db";
import { deployment } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, asc, eq, gt, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { queryMetric, type MetricScope } from "../../metrics/metric-query";
import { deploymentEnvironmentColumn } from "../../shared/query-builders";
import { getDeploymentComparisonInputSchema } from "../schema";
import { buildCommitUrl, computeComparisonWindows } from "./shared";

const SERIES_BUCKET_COUNT = 40;

const buildExploreScope = async (
  db: DB,
  clickhouse: ClickHouse,
  row: typeof deployment.$inferSelect,
  afterEnd: Date,
) => {
  const next = await db.query.deployment.findFirst({
    columns: { deployedAt: true },
    where: and(
      eq(deployment.appId, row.appId),
      eq(deployment.service, row.service),
      eq(deployment.environment, row.environment),
      inArray(deployment.status, ["success", "rolled_back"]),
      gt(deployment.deployedAt, row.deployedAt),
      lte(deployment.deployedAt, afterEnd),
    ),
    orderBy: asc(deployment.deployedAt),
  });
  // The log and trace explorers use inclusive end timestamps.
  const end = next ? new Date(next.deployedAt.getTime() - 1) : afterEnd;
  const where = `
    app_id = {appId:String}
    AND service_name = {service:String}
    AND ${deploymentEnvironmentColumn()} = {environment:String}
  `;
  const rank = `max(multiIf(
    {sha:String} != '' AND resource_attributes['service.version'] = {sha:String}, 3,
    resource_attributes['service.version'] = {version:String}, 2,
    resource_attributes['deployment.version'] = {version:String}, 1,
    0
  ))`;
  const result = await clickhouse.query({
    format: "JSONEachRow",
    query: `
      SELECT 'logs' AS signal, ${rank} AS match_rank FROM logs_raw
      WHERE ${where} AND timestamp BETWEEN parseDateTime64BestEffort({start:String})
        AND parseDateTime64BestEffort({end:String})
      UNION ALL
      SELECT 'traces' AS signal, ${rank} AS match_rank FROM traces_raw
      WHERE ${where} AND start_time BETWEEN parseDateTime64BestEffort({start:String})
        AND parseDateTime64BestEffort({end:String})
    `,
    query_params: {
      appId: row.appId,
      service: row.service,
      environment: row.environment,
      sha: row.commitSha ?? "",
      version: row.version,
      start: row.deployedAt.toISOString(),
      end: end.toISOString(),
    },
  });
  const ranks = new Map(
    (
      await result.json<{ signal: "logs" | "traces"; match_rank: number }>()
    ).map(({ signal, match_rank }) => [signal, match_rank]),
  );
  const versionFilter = (signal: "logs" | "traces") => {
    const match = ranks.get(signal);
    if (!match) return null;
    return {
      attribute:
        match === 1
          ? "resource.deployment.version"
          : "resource.service.version",
      value: match === 3 ? (row.commitSha ?? row.version) : row.version,
    };
  };
  return {
    endAtUtc: end.toISOString(),
    logVersionFilter: versionFilter("logs"),
    traceVersionFilter: versionFilter("traces"),
  };
};

const buildDenseBuckets = (
  rows: { bucket_index: number; value: number | null; points: number }[],
  start: Date,
  end: Date,
  bucketCount: number,
) => {
  const bucketMs = Math.max(
    Math.ceil((end.getTime() - start.getTime()) / bucketCount),
    1,
  );
  const byBucket = new Map(rows.map((row) => [row.bucket_index, row]));

  return Array.from({ length: bucketCount }, (_, index) => {
    const startAt = new Date(start.getTime() + index * bucketMs);
    const row = byBucket.get(index);
    return {
      startAtUtc: startAt.toISOString(),
      value:
        row?.value === null || row?.value === undefined ? 0 : Number(row.value),
      points: Number(row?.points ?? 0),
    };
  });
};

const runScopedComparison = async (
  clickhouse: ClickHouse,
  appId: string,
  scope: MetricScope,
  windows: ReturnType<typeof computeComparisonWindows>,
) => {
  const { beforeStart, beforeEnd, afterStart, afterEnd } = windows;

  const [
    errorBeforeRows,
    errorAfterRows,
    errorSeriesRows,
    p95BeforeRows,
    p95AfterRows,
    p95SeriesRows,
    p50BeforeRows,
    p50AfterRows,
    throughputBeforeRows,
    throughputAfterRows,
    throughputSeriesRows,
  ] = await Promise.all([
    queryMetric(clickhouse, {
      appId,
      name: "$request.error_rate",
      aggregation: "avg",
      start: beforeStart,
      end: beforeEnd,
      bucketCount: 1,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.error_rate",
      aggregation: "avg",
      start: afterStart,
      end: afterEnd,
      bucketCount: 1,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.error_rate",
      aggregation: "avg",
      start: beforeStart,
      end: afterEnd,
      bucketCount: SERIES_BUCKET_COUNT,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.duration",
      aggregation: "p95",
      start: beforeStart,
      end: beforeEnd,
      bucketCount: 1,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.duration",
      aggregation: "p95",
      start: afterStart,
      end: afterEnd,
      bucketCount: 1,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.duration",
      aggregation: "p95",
      start: beforeStart,
      end: afterEnd,
      bucketCount: SERIES_BUCKET_COUNT,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.duration",
      aggregation: "p50",
      start: beforeStart,
      end: beforeEnd,
      bucketCount: 1,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.duration",
      aggregation: "p50",
      start: afterStart,
      end: afterEnd,
      bucketCount: 1,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.count",
      aggregation: "rate_per_min",
      start: beforeStart,
      end: beforeEnd,
      bucketCount: 1,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.count",
      aggregation: "rate_per_min",
      start: afterStart,
      end: afterEnd,
      bucketCount: 1,
      groupBy: "none",
      scope,
    }),
    queryMetric(clickhouse, {
      appId,
      name: "$request.count",
      aggregation: "rate_per_min",
      start: beforeStart,
      end: afterEnd,
      bucketCount: SERIES_BUCKET_COUNT,
      groupBy: "none",
      scope,
    }),
  ]);

  const beforePoints = Number(throughputBeforeRows[0]?.points ?? 0);
  const afterPoints = Number(throughputAfterRows[0]?.points ?? 0);

  return {
    totalPoints: beforePoints + afterPoints,
    beforePoints,
    afterPoints,
    errorRate: {
      before: beforePoints > 0 ? (errorBeforeRows[0]?.value ?? null) : null,
      after: afterPoints > 0 ? (errorAfterRows[0]?.value ?? null) : null,
      series: buildDenseBuckets(
        errorSeriesRows,
        beforeStart,
        afterEnd,
        SERIES_BUCKET_COUNT,
      ),
    },
    latencyMs: {
      p95Before: beforePoints > 0 ? (p95BeforeRows[0]?.value ?? null) : null,
      p95After: afterPoints > 0 ? (p95AfterRows[0]?.value ?? null) : null,
      p50Before: beforePoints > 0 ? (p50BeforeRows[0]?.value ?? null) : null,
      p50After: afterPoints > 0 ? (p50AfterRows[0]?.value ?? null) : null,
      series: buildDenseBuckets(
        p95SeriesRows,
        beforeStart,
        afterEnd,
        SERIES_BUCKET_COUNT,
      ),
    },
    throughputPerMin: {
      before:
        beforePoints > 0 ? (throughputBeforeRows[0]?.value ?? null) : null,
      after: afterPoints > 0 ? (throughputAfterRows[0]?.value ?? null) : null,
      series: buildDenseBuckets(
        throughputSeriesRows,
        beforeStart,
        afterEnd,
        SERIES_BUCKET_COUNT,
      ),
    },
  };
};

const createGetDeploymentComparison =
  ({
    db,
    clickhouse,
    logger,
  }: {
    db: DB;
    clickhouse: ClickHouse;
    logger: Logger;
  }) =>
  async (
    input: z.input<typeof getDeploymentComparisonInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getDeploymentComparisonInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const row = await db.query.deployment.findFirst({
        where: and(
          eq(deployment.id, validated.data.id),
          eq(deployment.appId, context.appId),
        ),
      });

      if (!row) {
        return err("Deployment not found.");
      }

      const windows = computeComparisonWindows(
        row.deployedAt,
        validated.data.window,
      );

      let matchedEnvironment = true;
      const [environmentMetrics, explore] = await Promise.all([
        runScopedComparison(
          clickhouse,
          context.appId,
          {
            services: { include: [row.service], exclude: [] },
            environments: { include: [row.environment], exclude: [] },
          },
          windows,
        ),
        buildExploreScope(db, clickhouse, row, windows.afterEnd),
      ]);
      let metrics = environmentMetrics;

      if (metrics.totalPoints === 0) {
        const serviceOnly = await runScopedComparison(
          clickhouse,
          context.appId,
          {
            services: { include: [row.service], exclude: [] },
          },
          windows,
        );
        if (serviceOnly.totalPoints > 0) {
          matchedEnvironment = false;
          metrics = serviceOnly;
        }
      }

      const markerConditions = [
        eq(deployment.appId, context.appId),
        eq(deployment.service, row.service),
        gte(deployment.deployedAt, windows.beforeStart),
        lte(deployment.deployedAt, windows.afterEnd),
      ];
      if (matchedEnvironment) {
        markerConditions.push(eq(deployment.environment, row.environment));
      }

      const neighboringRows = await db
        .select({
          id: deployment.id,
          service: deployment.service,
          environment: deployment.environment,
          version: deployment.version,
          commitSha: deployment.commitSha,
          commitMessage: deployment.commitMessage,
          repositoryUrl: deployment.repositoryUrl,
          author: deployment.author,
          authorAvatarUrl: deployment.authorAvatarUrl,
          status: deployment.status,
          deployedAt: deployment.deployedAt,
        })
        .from(deployment)
        .where(and(...markerConditions))
        .orderBy(asc(deployment.deployedAt), asc(deployment.id))
        .limit(50);

      return ok({
        window: validated.data.window,
        matchedEnvironment,
        explore,
        isPartialWindow: windows.isPartialWindow,
        requestedWindowSeconds: windows.requestedWindowSeconds,
        effectiveWindowSeconds: windows.effectiveWindowSeconds,
        beforeStartAtUtc: windows.beforeStart.toISOString(),
        beforeEndAtUtc: windows.beforeEnd.toISOString(),
        afterStartAtUtc: windows.afterStart.toISOString(),
        afterEndAtUtc: windows.afterEnd.toISOString(),
        beforePoints: metrics.beforePoints,
        afterPoints: metrics.afterPoints,
        errorRate: metrics.errorRate,
        latencyMs: metrics.latencyMs,
        throughputPerMin: metrics.throughputPerMin,
        markers: neighboringRows.map((marker) => ({
          ...marker,
          commitUrl: buildCommitUrl(marker.repositoryUrl, marker.commitSha),
        })),
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getDeploymentComparison: failed to compare deployment telemetry",
        error as Error,
      );
      return err("Failed to compare deployment telemetry.");
    }
  };

export { createGetDeploymentComparison };
