import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { app, dashboard } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { dashboardLimit } from "$lib/dashboards/schema";
import { updateDashboardInputSchema } from "../schema";
const createUpdateDashboard =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof updateDashboardInputSchema>,
    context: { appId: string },
  ) => {
    const validated = updateDashboardInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Invalid dashboard.");
    try {
      const { id, revision, ...definition } = validated.data;
      const result = await db.transaction(async (tx) => {
        // Use the same app lock as creation to enforce the limit when publishing drafts.
        await tx
          .select({ id: app.id })
          .from(app)
          .where(eq(app.id, context.appId))
          .for("update");
        const [current] = await tx
          .select({ isDraft: dashboard.isDraft })
          .from(dashboard)
          .where(
            and(
              eq(dashboard.id, id),
              eq(dashboard.appId, context.appId),
              eq(dashboard.revision, revision),
              isNull(dashboard.deletedAt),
            ),
          )
          .for("update");
        if (!current)
          return err(
            "This dashboard changed or is no longer available. Reload before saving again.",
          );
        if (current.isDraft) {
          const [existing] = await tx
            .select({ count: count() })
            .from(dashboard)
            .where(
              and(
                eq(dashboard.appId, context.appId),
                isNull(dashboard.deletedAt),
                eq(dashboard.isDraft, false),
              ),
            );
          if (existing.count >= dashboardLimit)
            return err(
              `You can create up to ${dashboardLimit} dashboards per app.`,
            );
        }
        await tx
          .update(dashboard)
          .set({
            ...definition,
            isDraft: false,
            revision: revision + 1,
            updatedAt: new Date(),
          })
          .where(eq(dashboard.id, id));
        return ok({ id });
      });
      if (result.success) {
        logger.info("updateDashboard: dashboard saved", {
          appId: context.appId,
          dashboardId: result.data.id,
        });
      }
      return result;
    } catch (error) {
      recordError(error);
      logger.error(
        "updateDashboard: failed to update dashboard",
        error as Error,
      );
      return err("Failed to save dashboard.");
    }
  };
export { createUpdateDashboard };
