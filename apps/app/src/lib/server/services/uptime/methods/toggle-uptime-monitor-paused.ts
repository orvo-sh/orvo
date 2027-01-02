import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { uptimeMonitor, uptimeMonitorRegion } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { IncidentService } from "../../incident";
import { toggleUptimeMonitorPausedInputSchema } from "../schema";
import { buildUptimeIncidentSourceKey } from "../shared";
import { bumpStatusPagesForMonitor } from "../../status-page/shared";

const createToggleUptimeMonitorPaused =
  ({
    db,
    logger,
    incidentService,
  }: {
    db: DB;
    logger: Logger;
    incidentService: Pick<IncidentService, "resolveOpenIncidentBySourceKey">;
  }) =>
  async (
    input: z.input<typeof toggleUptimeMonitorPausedInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = toggleUptimeMonitorPausedInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const result = await db.transaction(async (tx) => {
        const existing = await tx.query.uptimeMonitor.findFirst({
          where: and(
            eq(uptimeMonitor.id, validated.data),
            eq(uptimeMonitor.appId, context.appId),
          ),
        });
        if (!existing) return null;

        const now = new Date();
        const pausing = existing.pausedAt === null;
        // A paused monitor is not down, and resumes from a clean slate.
        await tx
          .update(uptimeMonitor)
          .set({
            pausedAt: pausing ? now : null,
            status: "pending",
            statusChangedAt: now,
            updatedBy: context.userId,
          })
          .where(eq(uptimeMonitor.id, existing.id));
        await tx
          .delete(uptimeMonitorRegion)
          .where(eq(uptimeMonitorRegion.monitorId, existing.id));
        await bumpStatusPagesForMonitor(tx, existing.id);
        if (pausing) {
          await incidentService.resolveOpenIncidentBySourceKey(
            {
              appId: context.appId,
              sourceKey: buildUptimeIncidentSourceKey(existing.id),
              now,
              actorUserId: context.userId,
              metadata: { reason: "uptime_monitor_paused" },
            },
            tx,
          );
        }
        return { paused: pausing };
      });

      if (!result) {
        return err("Uptime monitor not found.");
      }

      logger.info(
        "toggleUptimeMonitorPaused: uptime monitor paused state changed",
        {
          appId: context.appId,
          userId: context.userId,
          monitorId: validated.data,
          paused: result.paused,
        },
      );
      return ok(result);
    } catch (error) {
      recordError(error);
      logger.error(
        "toggleUptimeMonitorPaused: failed to change uptime monitor paused state",
        error as Error,
      );
      return err("Failed to change uptime monitor paused state.");
    }
  };

export { createToggleUptimeMonitorPaused };
