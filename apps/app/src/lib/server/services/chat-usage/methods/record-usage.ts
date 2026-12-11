import { recordError } from "$lib/instrumentation";
import { eq, sql, type DB } from "@repo/db";
import { organizationUsage } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";

import { sumChatUsage, type ChatTokenUsage } from "./shared";

const createRecordUsage =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    calls: readonly ChatTokenUsage[],
    context: { organizationId: string },
  ) => {
    const { credits, totalTokens } = sumChatUsage(calls);
    if (credits === 0) return ok({ credits, totalTokens });

    try {
      const result = await db
        .update(organizationUsage)
        .set({
          chatCreditsUsed: sql`${organizationUsage.chatCreditsUsed} + ${credits}`,
        })
        .where(eq(organizationUsage.organizationId, context.organizationId))
        .returning({ chatCreditsUsed: organizationUsage.chatCreditsUsed });

      if (!result.length) {
        return err("Failed to record chat usage.");
      }

      return ok({ credits, totalTokens });
    } catch (error) {
      recordError(error);
      logger.error("recordUsage: failed to record chat usage", error as Error);
      return err("Failed to record chat usage.");
    }
  };

export { createRecordUsage };
