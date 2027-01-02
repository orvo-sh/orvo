import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import {
  uptimeMonitor,
  uptimeMonitorDestination,
  uptimeMonitorRegion,
} from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { updateUptimeMonitorInputSchema } from "../schema";
import { uniqueValues } from "../shared";

const createUpdateUptimeMonitor =
  ({
    db,
    logger,
    loadDestinations,
  }: {
    db: DB;
    logger: Logger;
    loadDestinations: (
      appId: string,
      destinationIds: string[],
    ) => Promise<
      | { success: true; data: { destinations: unknown[] } }
      | { success: false; error: string }
    >;
  }) =>
  async (
    input: z.input<typeof updateUptimeMonitorInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = updateUptimeMonitorInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const {
        id,
        destinationIds: requestedDestinationIds,
        ...fields
      } = validated.data;
      const destinationIds = uniqueValues(requestedDestinationIds);
      const destinations = await loadDestinations(
        context.appId,
        destinationIds,
      );
      if (!destinations.success) {
        return destinations;
      }

      const updated = await db.transaction(async (tx) => {
        // A new revision makes probers pick up the change and drop results for the old settings.
        const rows = await tx
          .update(uptimeMonitor)
          .set({
            ...fields,
            revision: sql`${uptimeMonitor.revision} + 1`,
            updatedBy: context.userId,
          })
          .where(
            and(
              eq(uptimeMonitor.id, id),
              eq(uptimeMonitor.appId, context.appId),
            ),
          )
          .returning({ id: uptimeMonitor.id });
        if (rows.length === 0) return false;

        // Streaks measured against the old settings no longer mean anything.
        await tx
          .delete(uptimeMonitorRegion)
          .where(eq(uptimeMonitorRegion.monitorId, id));
        await tx
          .delete(uptimeMonitorDestination)
          .where(eq(uptimeMonitorDestination.uptimeMonitorId, id));
        if (destinationIds.length > 0) {
          await tx.insert(uptimeMonitorDestination).values(
            destinationIds.map((destinationId) => ({
              uptimeMonitorId: id,
              destinationId,
            })),
          );
        }
        return true;
      });

      if (!updated) {
        return err("Uptime monitor not found.");
      }

      logger.info("updateUptimeMonitor: uptime monitor updated", {
        appId: context.appId,
        userId: context.userId,
        monitorId: id,
      });
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error(
        "updateUptimeMonitor: failed to update uptime monitor",
        error as Error,
      );
      return err("Failed to update uptime monitor.");
    }
  };

export { createUpdateUptimeMonitor };
