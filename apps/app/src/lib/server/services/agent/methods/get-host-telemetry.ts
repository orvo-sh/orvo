import { recordError } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { DB } from "@repo/db";
import { agentInstallation } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq, isNull } from "drizzle-orm";

import { normalizeDateTime, quote } from "../../shared/query-builders";
import { agentVersion, compareAgentVersions } from "../version";

const createGetHostTelemetry =
  ({
    db,
    clickhouse,
    logger,
  }: {
    db: DB;
    clickhouse: ClickHouse;
    logger: Logger;
  }) =>
  async (context: { appId: string }) => {
    try {
      const [installations, metricsResult, diskResult] = await Promise.all([
        db
          .select({ hostId: agentInstallation.hostId })
          .from(agentInstallation)
          .where(
            and(
              eq(agentInstallation.appId, context.appId),
              isNull(agentInstallation.revokedAt),
            ),
          ),
        clickhouse.query({
          format: "JSONEachRow",
          query: `
          SELECT
            latest.host_id AS host_id,
            latest.host_name AS host_name,
            latest.host_arch AS host_arch,
            latest.os_type AS os_type,
            latest.environment AS environment,
            latest.agent_version AS agent_version,
            latest.last_seen AS last_seen,
            current.cpu_idle AS cpu_idle,
            current.memory_utilization AS memory_utilization,
            current.load_1m AS load_1m
          FROM (
            SELECT
              host_id,
              argMaxMerge(host_name) AS host_name,
              argMaxMerge(host_arch) AS host_arch,
              argMaxMerge(os_type) AS os_type,
              argMaxMerge(deployment_environment) AS environment,
              argMaxMerge(agent_version) AS agent_version,
              max(last_seen) AS last_seen
            FROM host_metrics_latest
            WHERE app_id = ${quote(context.appId)}
            GROUP BY host_id
          ) AS latest
          LEFT JOIN (
            SELECT
              host_id,
              avgOrNullIf(
                coalesce(value_double, toFloat64(value_int)),
                metric_name = 'system.cpu.utilization'
                  AND attributes['state'] = 'idle'
              ) AS cpu_idle,
              maxOrNullIf(
                coalesce(value_double, toFloat64(value_int)),
                metric_name = 'system.memory.utilization'
                  AND (attributes['state'] = '' OR attributes['state'] = 'used')
              ) AS memory_utilization,
              avgOrNullIf(
                coalesce(value_double, toFloat64(value_int)),
                metric_name = 'system.cpu.load_average.1m'
              ) AS load_1m
            FROM metrics_raw
            WHERE app_id = ${quote(context.appId)}
              AND entity_kind = 'host'
              AND host_id != ''
              AND metric_name IN (
                'system.cpu.utilization',
                'system.memory.utilization',
                'system.cpu.load_average.1m'
              )
              AND time >= now() - INTERVAL 90 SECOND
            GROUP BY host_id
          ) AS current USING (host_id)
        `,
        }),
        clickhouse.query({
          format: "JSONEachRow",
          query: `
            SELECT
              host_id,
              sum(used_bytes) AS disk_used_bytes,
              sum(used_bytes + free_bytes + reserved_bytes) AS disk_total_bytes
            FROM (
              SELECT
                host_id,
                attributes['device'] AS device,
                argMaxIf(
                  coalesce(value_double, toFloat64(value_int)),
                  time,
                  attributes['state'] = 'used'
                ) AS used_bytes,
                argMaxIf(
                  coalesce(value_double, toFloat64(value_int)),
                  time,
                  attributes['state'] = 'free'
                ) AS free_bytes,
                argMaxIf(
                  coalesce(value_double, toFloat64(value_int)),
                  time,
                  attributes['state'] = 'reserved'
                ) AS reserved_bytes
              FROM metrics_raw
              WHERE app_id = ${quote(context.appId)}
                AND entity_kind = 'host'
                AND host_id != ''
                AND metric_name = 'system.filesystem.usage'
                AND attributes['mode'] = 'rw'
                AND attributes['device'] != ''
                AND time >= now() - INTERVAL 90 SECOND
              GROUP BY host_id, device
            )
            GROUP BY host_id
          `,
        }),
      ]);

      const [rows, diskRows] = await Promise.all([
        metricsResult.json<{
          host_id: string;
          host_name: string;
          host_arch: string;
          os_type: string;
          environment: string;
          agent_version: string;
          last_seen: string;
          cpu_idle: number | string | null;
          memory_utilization: number | string | null;
          load_1m: number | string | null;
        }>(),
        diskResult.json<{
          host_id: string;
          disk_used_bytes: number | string;
          disk_total_bytes: number | string;
        }>(),
      ]);
      const installedHostIds = new Set(
        installations.map(({ hostId }) => hostId),
      );
      const diskByHost = new Map(diskRows.map((row) => [row.host_id, row]));
      const now = Date.now();

      return ok({
        hostIds: [...installedHostIds],
        hosts: rows
          .filter((row) => installedHostIds.has(row.host_id))
          .map((metrics) => {
            const disk = diskByHost.get(metrics.host_id);
            const lastSeen = normalizeDateTime(metrics.last_seen);
            const reporting = now - new Date(lastSeen).getTime() <= 120_000;
            const reportedAgentVersion = metrics.agent_version || null;
            const toMetricNumber = (
              value: number | string | null | undefined,
              multiplier = 1,
            ) => {
              const number = Number(value);
              return reporting && value != null && Number.isFinite(number)
                ? number * multiplier
                : null;
            };
            const cpuIdle = toMetricNumber(metrics.cpu_idle);

            return {
              hostId: metrics.host_id,
              hostName: metrics.host_name,
              operatingSystem: metrics.os_type,
              architecture: metrics.host_arch,
              environment: metrics.environment,
              agentVersion: reportedAgentVersion,
              latestAgentVersion: agentVersion,
              updateAvailable:
                reportedAgentVersion !== null &&
                compareAgentVersions(reportedAgentVersion, agentVersion) < 0,
              lastSeen,
              reporting,
              cpuUtilization:
                cpuIdle === null
                  ? null
                  : Math.max(0, Math.min(1, 1 - cpuIdle)) * 100,
              memoryUtilization: toMetricNumber(
                metrics.memory_utilization,
                100,
              ),
              diskUsedBytes: toMetricNumber(disk?.disk_used_bytes),
              diskTotalBytes: toMetricNumber(disk?.disk_total_bytes),
              load1m: toMetricNumber(metrics.load_1m),
            };
          }),
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getHostTelemetry: failed to get host telemetry",
        error as Error,
      );
      return err("Failed to get host telemetry.");
    }
  };

export { createGetHostTelemetry };
