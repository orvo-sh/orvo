import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { uptimeMonitor } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { asc, eq } from "drizzle-orm";

const uptimeMonitorDetails = {
  destinations: { columns: { destinationId: true } },
  regions: true,
} as const;

const shapeUptimeMonitor = <
  T extends {
    destinations: { destinationId: string }[];
    pausedAt: Date | null;
  },
>(
  monitor: T,
) => ({
  ...monitor,
  destinationIds: monitor.destinations.map(
    (destination) => destination.destinationId,
  ),
  isPaused: monitor.pausedAt !== null,
});

const createListUptimeMonitors =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (context: { appId: string }) => {
    try {
      const monitors = await db.query.uptimeMonitor.findMany({
        where: eq(uptimeMonitor.appId, context.appId),
        with: uptimeMonitorDetails,
        orderBy: [asc(uptimeMonitor.name)],
      });
      return ok({ monitors: monitors.map(shapeUptimeMonitor) });
    } catch (error) {
      recordError(error);
      logger.error(
        "listUptimeMonitors: failed to load uptime monitors",
        error as Error,
      );
      return err("Failed to load uptime monitors.");
    }
  };

export { createListUptimeMonitors, shapeUptimeMonitor, uptimeMonitorDetails };
