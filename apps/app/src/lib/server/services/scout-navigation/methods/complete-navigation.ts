import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { organizationUsage, scoutNavigation } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { completeScoutNavigationSchema } from "../schema";

const createCompleteNavigation =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof completeScoutNavigationSchema>,
    context: {
      appId: string;
      organizationId: string;
      userId: string;
    },
  ) => {
    const parsed = completeScoutNavigationSchema.safeParse(input);
    if (!parsed.success) return err("Invalid Scout navigation.");

    const { id, href } = parsed.data;
    const { appId, organizationId, userId } = context;
    const ownedNavigation = and(
      eq(scoutNavigation.id, id),
      eq(scoutNavigation.appId, appId),
      eq(scoutNavigation.organizationId, organizationId),
      eq(scoutNavigation.userId, userId),
    );

    try {
      return await db.transaction(async (tx) => {
        const [completed] = await tx
          .update(scoutNavigation)
          .set({ completedAt: new Date(), href })
          .where(
            and(
              ownedNavigation,
              sql`${href} = ANY(string_to_array(${scoutNavigation.href}, chr(10)))`,
              isNull(scoutNavigation.completedAt),
              isNotNull(scoutNavigation.credits),
              gt(
                scoutNavigation.createdAt,
                new Date(Date.now() - 10 * 60 * 1000),
              ),
            ),
          )
          .returning({ credits: scoutNavigation.credits });
        if (!completed) {
          const existing = await tx.query.scoutNavigation.findFirst({
            where: and(
              ownedNavigation,
              eq(scoutNavigation.href, href),
              isNotNull(scoutNavigation.completedAt),
            ),
            columns: { credits: true },
          });
          return existing?.credits == null
            ? err("This navigation has expired.")
            : ok({ credits: existing.credits });
        }
        const [updated] = await tx
          .update(organizationUsage)
          .set({
            chatCreditsUsed: sql`${organizationUsage.chatCreditsUsed} + ${completed.credits}`,
          })
          .where(eq(organizationUsage.organizationId, organizationId))
          .returning({ organizationId: organizationUsage.organizationId });
        if (!updated) throw new Error("Organization usage is missing.");
        return ok({ credits: completed.credits });
      });
    } catch (error) {
      const failure = new Error(
        `Could not settle Scout receipt ${id} for app ${appId} (${error instanceof Error ? error.name : "unknown"})`,
      );
      recordError(failure);
      logger.error("completeNavigation: failed to record Scout usage", failure);
      return err("Couldn’t record Scout usage.");
    }
  };

export { createCompleteNavigation };
