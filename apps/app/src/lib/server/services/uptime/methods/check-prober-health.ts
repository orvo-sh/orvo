import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { uptimeMonitor, uptimeMonitorRegion } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { uptimeRegions } from "@repo/uptime-core";
import { err, ok } from "@repo/utils";
import { eq, isNull, sql } from "drizzle-orm";

/** A region that sends nothing for this long while others are probing is reported as silent. */
const SILENT_AFTER_MS = 5 * 60_000;
/** Monitors not checked anywhere for this long don't count: there is nothing to probe. */
const ACTIVE_WITHIN_MS = 60 * 60_000;

type RegionLastSeen = { region: string; lastSeenAt: Date | null };

/**
 * Which regions have gone quiet. Pure, for testing. With no recent results anywhere the probers
 * are idle (no billable monitors), not broken, so nothing is reported.
 */
const findSilentRegions = (
  rows: RegionLastSeen[],
  now: number,
  regions: readonly string[] = uptimeRegions,
) => {
  const lastSeen = new Map(
    rows.map((row) => [row.region, row.lastSeenAt?.getTime() ?? null]),
  );
  const newest = Math.max(
    0,
    ...[...lastSeen.values()].map((value) => value ?? 0),
  );
  if (now - newest > ACTIVE_WITHIN_MS) return [];
  return regions
    .map((region) => ({ region, lastSeenAt: lastSeen.get(region) ?? null }))
    .filter(
      ({ lastSeenAt }) =>
        lastSeenAt === null || now - lastSeenAt > SILENT_AFTER_MS,
    );
};

/**
 * The probers' watchdog. Logs an error each minute for every silent region; with Orvo's own
 * telemetry those lines drive an alert, and a recovery line ends it.
 */
const createCheckProberHealth = ({
  db,
  logger,
}: {
  db: DB;
  logger: Logger;
}) => {
  let silent = new Set<string>();

  return async () => {
    try {
      const rows = await db
        .select({
          region: uptimeMonitorRegion.region,
          lastSeenAt:
            sql<Date | null>`max(${uptimeMonitorRegion.lastCheckedAt})`.mapWith(
              (value: string | Date | null) =>
                value === null ? null : new Date(value),
            ),
        })
        .from(uptimeMonitorRegion)
        .innerJoin(
          uptimeMonitor,
          eq(uptimeMonitor.id, uptimeMonitorRegion.monitorId),
        )
        .where(isNull(uptimeMonitor.pausedAt))
        .groupBy(uptimeMonitorRegion.region);

      const now = Date.now();
      const silentNow = findSilentRegions(rows, now);
      for (const { region, lastSeenAt } of silentNow) {
        logger.error(
          "uptime: prober region silent",
          new Error(
            `Uptime prober region ${region} has sent no results ${
              lastSeenAt === null
                ? "yet"
                : `since ${new Date(lastSeenAt).toISOString()}`
            }`,
          ),
        );
      }
      const silentRegions = new Set(silentNow.map(({ region }) => region));
      for (const region of silent) {
        if (!silentRegions.has(region))
          logger.info("uptime: prober region recovered", { region });
      }
      silent = silentRegions;
      return ok({ silent: [...silentRegions] });
    } catch (error) {
      recordError(error);
      logger.error(
        "checkProberHealth: failed to check uptime prober health",
        error as Error,
      );
      return err("Failed to check uptime prober health.");
    }
  };
};

export { createCheckProberHealth, findSilentRegions };
