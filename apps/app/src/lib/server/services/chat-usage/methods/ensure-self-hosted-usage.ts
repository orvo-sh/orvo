import { and, eq, lte, or, isNull } from "drizzle-orm";
import type { DB, Tx } from "@repo/db";
import { organizationUsage } from "@repo/db/schema";
import { genId } from "@repo/utils";

const createEnsureSelfHostedUsage =
  ({
    db,
    credits,
    retentionDays,
  }: {
    db: DB;
    credits: number;
    retentionDays: number;
  }) =>
  async (organizationId: string, tx?: Tx) => {
    const now = new Date();
    const periodStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );
    const periodEnd = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
    );
    const currentDb = tx ?? db;
    await currentDb
      .insert(organizationUsage)
      .values({
        id: genId("orgu"),
        organizationId,
        logsRetentionDays: retentionDays,
        tracesRetentionDays: retentionDays,
        metricsRetentionDays: retentionDays,
        ingestLimitBytes: 0,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        chatCreditsIncluded: credits,
      })
      .onConflictDoNothing({ target: organizationUsage.organizationId });
    // Preserve an admitted run across the month boundary; renew after its lease ends.
    await currentDb
      .update(organizationUsage)
      .set({
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        chatCreditsIncluded: credits,
        chatCreditsUsed: 0,
      })
      .where(
        and(
          eq(organizationUsage.organizationId, organizationId),
          lte(organizationUsage.currentPeriodEnd, now),
          or(
            isNull(organizationUsage.scoutRunExpiresAt),
            lte(organizationUsage.scoutRunExpiresAt, now),
          ),
        ),
      );
  };

export { createEnsureSelfHostedUsage };
