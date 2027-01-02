import { sql } from "drizzle-orm";
import { appAccessCondition } from "./shared";
import { recordError } from "$lib/instrumentation";
import { and, eq, isNull, type DB } from "@repo/db";
import { app } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { z } from "zod";

import { getAppInputSchema } from "../schema";

const createGetApp =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof getAppInputSchema>,
    context: { organizationId: string; userId?: string },
  ) => {
    const validated = getAppInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const [row] = await db
        .select({
          app,
          allowed:
            context.userId !== undefined
              ? appAccessCondition(db, {
                  organizationId: context.organizationId,
                  userId: context.userId,
                })
              : sql<boolean>`true`,
        })
        .from(app)
        .where(
          and(
            eq(app.id, validated.data.id),
            isNull(app.deletionRequestedAt),
            eq(app.organizationId, context.organizationId),
          ),
        )
        .limit(1);

      if (!row) {
        return err("App not found.");
      }

      if (!row.allowed) return err("You do not have access to this app.");
      return ok({ app: row.app });
    } catch (error) {
      recordError(error);
      logger.error("getApp: failed to load app", error as Error);
      return err("Failed to load app.");
    }
  };

export { createGetApp };
