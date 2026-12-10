import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { dashboard } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { dashboardIdInputSchema } from "../schema";

const createTouchDashboardDraft =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof dashboardIdInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = dashboardIdInputSchema.safeParse(input);
    if (!validated.success) return err("Invalid dashboard ID.");
    try {
      await db
        .update(dashboard)
        .set({ updatedAt: new Date() })
        .where(
          and(
            eq(dashboard.id, validated.data.id),
            eq(dashboard.appId, context.appId),
            eq(dashboard.createdBy, context.userId),
            eq(dashboard.isDraft, true),
          ),
        );
      return ok(undefined);
    } catch (error) {
      recordError(error);
      logger.error(
        "touchDashboardDraft: failed to record activity for dashboard draft",
        error as Error,
      );
      return err("Failed to record activity for dashboard draft.");
    }
  };
export { createTouchDashboardDraft };
