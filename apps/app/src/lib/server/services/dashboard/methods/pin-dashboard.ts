import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { app, dashboard, dashboardPin } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { dashboardPinLimit } from "$lib/dashboards/schema";
import { pinDashboardInputSchema } from "../schema";
const createPinDashboard =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof pinDashboardInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = pinDashboardInputSchema.safeParse(input);
    if (!validated.success) return err("Invalid dashboard pin.");
    try {
      let changed = false;
      const result = await db.transaction(async (tx) => {
        // Serialize pins per app, including concurrent requests from different tabs.
        await tx
          .select({ id: app.id })
          .from(app)
          .where(eq(app.id, context.appId))
          .for("update");
        const [row] = await tx
          .select({ id: dashboard.id })
          .from(dashboard)
          .where(
            and(
              eq(dashboard.id, validated.data.id),
              eq(dashboard.appId, context.appId),
              isNull(dashboard.deletedAt),
              eq(dashboard.isDraft, false),
            ),
          );
        if (!row) return err("Dashboard not found.");
        const match = and(
          eq(dashboardPin.dashboardId, row.id),
          eq(dashboardPin.userId, context.userId),
        );
        if (validated.data.pinned) {
          const [existing] = await tx
            .select({ id: dashboardPin.dashboardId })
            .from(dashboardPin)
            .where(match);
          if (existing) return ok({ id: row.id });
          const [pinned] = await tx
            .select({ count: count() })
            .from(dashboardPin)
            .innerJoin(dashboard, eq(dashboardPin.dashboardId, dashboard.id))
            .where(
              and(
                eq(dashboardPin.userId, context.userId),
                eq(dashboard.appId, context.appId),
                isNull(dashboard.deletedAt),
                eq(dashboard.isDraft, false),
              ),
            );
          if (pinned.count >= dashboardPinLimit)
            return err(
              `You can pin up to ${dashboardPinLimit} dashboards per app.`,
            );
          await tx
            .insert(dashboardPin)
            .values({ dashboardId: row.id, userId: context.userId })
            .onConflictDoNothing();
          changed = true;
        } else {
          const deleted = await tx
            .delete(dashboardPin)
            .where(match)
            .returning({ id: dashboardPin.dashboardId });
          changed = deleted.length > 0;
        }
        return ok({ id: row.id });
      });
      if (result.success && changed) {
        logger.info("pinDashboard: dashboard pin updated", {
          appId: context.appId,
          userId: context.userId,
          dashboardId: result.data.id,
          pinned: validated.data.pinned,
        });
      }
      return result;
    } catch (error) {
      recordError(error);
      logger.error("pinDashboard: failed to pin dashboard", error as Error);
      return err("Failed to update dashboard pin.");
    }
  };
export { createPinDashboard };
