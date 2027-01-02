import { recordError } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { DB } from "@repo/db";
import { uptimeMonitor } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { quote, toDateTime64 } from "../../shared/query-builders";
import { getUptimeMonitorInputSchema } from "../schema";

const BUCKET_MS = 30 * 60 * 1000;
const BUCKETS = 48;

/**
 * The last 24 hours in 30-minute buckets (checks, failures, p95 response time) plus uptime
 * over 24 hours and 7 days. A bucket is `down` when most of its checks failed, `degraded` when
 * some did, and `empty` when no prober reported.
 */
const createGetUptimeHistory =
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
    input: z.input<typeof getUptimeMonitorInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getUptimeMonitorInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const monitor = await db.query.uptimeMonitor.findFirst({
        columns: { id: true },
        where: and(
          eq(uptimeMonitor.id, validated.data),
          eq(uptimeMonitor.appId, context.appId),
        ),
      });
      if (!monitor) {
        return err("Uptime monitor not found.");
      }

      const now = Date.now();
      const firstBucketMs =
        Math.floor(now / BUCKET_MS) * BUCKET_MS - (BUCKETS - 1) * BUCKET_MS;
      const scope = `app_id = ${quote(context.appId)} AND monitor_id = ${quote(monitor.id)}`;

      const [bucketResult, totalsResult] = await Promise.all([
        clickhouse.query({
          format: "JSONEachRow",
          query: `
            SELECT
              intDiv(toUnixTimestamp64Milli(checked_at), ${BUCKET_MS}) * ${BUCKET_MS} AS bucket_start_ms,
              count() AS total,
              countIf(NOT ok) AS failed,
              quantile(0.95)(duration_ms) AS p95_ms
            FROM uptime_checks
            WHERE ${scope} AND checked_at >= ${toDateTime64(new Date(firstBucketMs))}
            GROUP BY bucket_start_ms
            ORDER BY bucket_start_ms ASC
          `,
        }),
        clickhouse.query({
          format: "JSONEachRow",
          query: `
            SELECT
              countIf(checked_at >= ${toDateTime64(new Date(now - 24 * 3600 * 1000))}) AS total_24h,
              countIf(ok AND checked_at >= ${toDateTime64(new Date(now - 24 * 3600 * 1000))}) AS ok_24h,
              count() AS total_7d,
              countIf(ok) AS ok_7d
            FROM uptime_checks
            WHERE ${scope} AND checked_at >= ${toDateTime64(new Date(now - 7 * 24 * 3600 * 1000))}
          `,
        }),
      ]);

      const rows = (await bucketResult.json()) as unknown as Array<{
        bucket_start_ms: number | string;
        total: number | string;
        failed: number | string;
        p95_ms: number | string;
      }>;
      const [totals] = (await totalsResult.json()) as unknown as Array<{
        total_24h: number | string;
        ok_24h: number | string;
        total_7d: number | string;
        ok_7d: number | string;
      }>;

      const byBucket = new Map(
        rows.map((row) => [Number(row.bucket_start_ms), row]),
      );
      const buckets = Array.from({ length: BUCKETS }, (_, index) => {
        const startMs = firstBucketMs + index * BUCKET_MS;
        const row = byBucket.get(startMs);
        const total = Number(row?.total ?? 0);
        const failed = Number(row?.failed ?? 0);
        return {
          startAt: new Date(startMs),
          endAt: new Date(startMs + BUCKET_MS),
          total,
          failed,
          p95Ms: row ? Math.round(Number(row.p95_ms)) : null,
          status:
            total === 0
              ? ("empty" as const)
              : failed * 2 > total
                ? ("down" as const)
                : failed > 0
                  ? ("degraded" as const)
                  : ("up" as const),
        };
      });

      const percent = (okCount: number, total: number) =>
        total === 0 ? null : Math.round((okCount / total) * 10000) / 100;

      return ok({
        history: {
          buckets,
          uptime24h: percent(
            Number(totals?.ok_24h ?? 0),
            Number(totals?.total_24h ?? 0),
          ),
          uptime7d: percent(
            Number(totals?.ok_7d ?? 0),
            Number(totals?.total_7d ?? 0),
          ),
        },
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getUptimeHistory: failed to load uptime history",
        error as Error,
      );
      return err("Failed to load uptime history.");
    }
  };

export { createGetUptimeHistory };
