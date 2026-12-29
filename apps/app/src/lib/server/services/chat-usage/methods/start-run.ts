import type { DB } from "@repo/db";
import { organizationUsage } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { err, genId, ok } from "@repo/utils";
import { getAvailableChatCredits } from "./shared";
import type { createGetUsage } from "./get-usage";

const createStartRun =
  ({
    db,
    getUsage,
    ensureUsage,
  }: {
    db: DB;
    getUsage: ReturnType<typeof createGetUsage>;
    ensureUsage?: (organizationId: string) => Promise<void>;
  }) =>
  async (context: { organizationId: string }) => {
    await ensureUsage?.(context.organizationId);
    return db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(organizationUsage)
        .where(eq(organizationUsage.organizationId, context.organizationId))
        .for("update");
      if (!current) return err("Failed to load chat usage.");
      if (
        current.scoutRunId &&
        current.scoutRunExpiresAt &&
        current.scoutRunExpiresAt > new Date()
      )
        return err(
          "Scout is already running for this organization. Please try again shortly.",
        );
      const usage = await getUsage(context, tx);
      if (!usage.success) return usage;
      if (usage.data.remainingCredits <= 0 && !usage.data.canUseOverage)
        return err(
          "This organization has used its Scout credits for the current billing period.",
        );
      const id = genId("scoutrun");
      await tx
        .update(organizationUsage)
        .set({
          scoutRunId: id,
          scoutRunExpiresAt: new Date(Date.now() + 16 * 60_000),
        })
        .where(eq(organizationUsage.id, current.id));
      return ok({ id, creditLimit: getAvailableChatCredits(usage.data) });
    });
  };

export { createStartRun };
