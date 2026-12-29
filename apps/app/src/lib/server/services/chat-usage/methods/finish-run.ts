import type { DB } from "@repo/db";
import { organizationUsage } from "@repo/db/schema";
import { and, eq } from "drizzle-orm";

const createFinishRun =
  ({ db }: { db: DB }) =>
  async (input: { id: string }, context: { organizationId: string }) => {
    await db
      .update(organizationUsage)
      .set({ scoutRunId: null, scoutRunExpiresAt: null })
      .where(
        and(
          eq(organizationUsage.organizationId, context.organizationId),
          eq(organizationUsage.scoutRunId, input.id),
        ),
      );
  };

export { createFinishRun };
