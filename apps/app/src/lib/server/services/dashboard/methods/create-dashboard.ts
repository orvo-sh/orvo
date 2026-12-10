import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { app, dashboard } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok, genId } from "@repo/utils";
import { and, count, eq, isNull } from "drizzle-orm";
import { dashboardLimit } from "$lib/dashboards/schema";
import { z } from "zod";

import { createDashboardInputSchema } from "../schema";
const createCreateDashboard =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof createDashboardInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = createDashboardInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Invalid dashboard.");
    try {
      const result = await db.transaction(async (tx) => {
        // Serialize creation per app so concurrent requests cannot exceed the limit.
        const [currentApp] = await tx
          .select({ id: app.id })
          .from(app)
          .where(eq(app.id, context.appId))
          .for("update");
        if (!currentApp) return err("App not found.");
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
        const id = genId("dash");
        await tx.insert(dashboard).values({
          ...validated.data,
          id,
          appId: context.appId,
          createdBy: context.userId,
        });
        return ok({ id });
      });
      if (result.success && !validated.data.isDraft) {
        logger.info("createDashboard: dashboard created", {
          appId: context.appId,
          userId: context.userId,
          dashboardId: result.data.id,
        });
      }
      return result;
    } catch (error) {
      recordError(error);
      logger.error(
        "createDashboard: failed to create dashboard",
        error as Error,
      );
      return err("Failed to create dashboard.");
    }
  };
export { createCreateDashboard };
