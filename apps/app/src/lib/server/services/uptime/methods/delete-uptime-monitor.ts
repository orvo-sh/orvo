import { recordError } from "$lib/instrumentation";
import type { DB, Tx } from "@repo/db";
import { uptimeMonitor } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { IncidentService } from "../../incident";
import { deleteUptimeMonitorInputSchema } from "../schema";
import { buildUptimeIncidentSourceKey } from "../shared";
import { bumpStatusPagesForMonitor } from "../../status-page/shared";

const createDeleteUptimeMonitor =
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
    input: z.input<typeof deleteUptimeMonitorInputSchema>,
    context: { appId: string },
  ) => {
    const validated = deleteUptimeMonitorInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const deleted = await db.transaction(async (tx: Tx) => {
        const existing = await tx.query.uptimeMonitor.findFirst({
          where: and(
            eq(uptimeMonitor.id, validated.data),
            eq(uptimeMonitor.appId, context.appId),
          ),
        });
        if (!existing) return false;

        await incidentService.resolveOpenIncidentBySourceKey(
          {
            appId: context.appId,
            sourceKey: buildUptimeIncidentSourceKey(existing.id),
            now: new Date(),
            metadata: { reason: "uptime_monitor_deleted" },
          },
          tx,
        );
        // Its components become manual; the pages must say so before the link is gone.
        await bumpStatusPagesForMonitor(tx, existing.id);
        await tx.delete(uptimeMonitor).where(eq(uptimeMonitor.id, existing.id));
        return true;
      });

      if (!deleted) {
        return err("Uptime monitor not found.");
      }

      logger.info("deleteUptimeMonitor: uptime monitor deleted", {
        appId: context.appId,
        monitorId: validated.data,
      });
      return ok(undefined);
    } catch (error) {
      recordError(error);
      logger.error(
        "deleteUptimeMonitor: failed to delete uptime monitor",
        error as Error,
      );
      return err("Failed to delete uptime monitor.");
    }
  };

export { createDeleteUptimeMonitor };
