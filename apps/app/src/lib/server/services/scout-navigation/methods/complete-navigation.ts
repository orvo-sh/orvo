import type { ChatUsageService } from "../../chat-usage";
import { getAvailableChatCredits } from "../../chat-usage/methods/shared";
import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { organizationUsage, scoutNavigation } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { completeScoutNavigationSchema } from "../schema";

const createCompleteNavigation =
  ({
    db,
    logger,
    usage,
  }: {
    db: DB;
    logger: Logger;
    usage: Pick<ChatUsageService, "getUsage">;
  }) =>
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
        const [receipt] = await tx
          .select()
          .from(scoutNavigation)
          .where(ownedNavigation)
          .for("update");
        if (receipt?.completedAt)
          return receipt.href === href && receipt.credits != null
            ? ok({ credits: receipt.credits })
            : err("This navigation has expired.");
        if (
          !receipt ||
          receipt.credits == null ||
          receipt.createdAt.getTime() <= Date.now() - 10 * 60_000 ||
          !receipt.href?.split("\n").includes(href)
        )
          return err("This navigation has expired.");
        await tx
          .select({ id: organizationUsage.id })
          .from(organizationUsage)
          .where(eq(organizationUsage.organizationId, organizationId))
          .for("update");
        const allowance = await usage.getUsage({ organizationId }, tx);
        if (!allowance.success) return allowance;
        if (receipt.credits > getAvailableChatCredits(allowance.data))
          return err(
            "This organization has used its Scout credits for the current billing period.",
          );
        await tx
          .update(scoutNavigation)
          .set({ completedAt: new Date(), href })
          .where(ownedNavigation);
        const [updated] = await tx
          .update(organizationUsage)
          .set({
            chatCreditsUsed: sql`${organizationUsage.chatCreditsUsed} + ${receipt.credits}`,
          })
          .where(eq(organizationUsage.organizationId, organizationId))
          .returning({ organizationId: organizationUsage.organizationId });
        if (!updated) throw new Error("Organization usage is missing.");
        return ok({ credits: receipt.credits });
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
