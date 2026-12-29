import { recordError } from "$lib/instrumentation";
import { and, eq, type DB, type Tx } from "@repo/db";
import { app, member, organization } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { z } from "zod";

import { deleteAppInputSchema } from "../schema";
import type { createDeleteAppData } from "./delete-app-data";
import { appAccessCondition } from "./shared";

const createDeleteApp =
  ({
    db,
    logger,
    deleteAppData,
  }: {
    db: DB;
    logger: Logger;
    deleteAppData: ReturnType<typeof createDeleteAppData>;
  }) =>
  async (
    input: z.input<typeof deleteAppInputSchema>,
    context: { organizationId: string; userId: string },
    tx?: Tx,
  ) => {
    const validated = deleteAppInputSchema.safeParse(input);
    if (!validated.success)
      return err("Enter the app name to confirm deletion.");
    const startedAt = Date.now();

    let deletionStarted = Boolean(tx);
    try {
      const remove = async (currentDb: Tx, prepare = false) => {
        // Use the same parent → member → app lock order as organization deletion.
        const [parent] = await currentDb
          .select({ id: organization.id })
          .from(organization)
          .where(eq(organization.id, context.organizationId))
          .for("update");
        if (!parent) return err("Organization not found.");
        const [membership] = await currentDb
          .select({ role: member.role })
          .from(member)
          .where(
            and(
              eq(member.organizationId, context.organizationId),
              eq(member.userId, context.userId),
            ),
          )
          .for("update");
        // Persisted deletion intent remains authorized if membership later changes.
        // Only its original requester can resume without a current admin grant.
        const pending = await currentDb.query.app.findFirst({
          columns: { deletionRequestedBy: true },
          where: and(
            eq(app.id, validated.data.id),
            eq(app.organizationId, context.organizationId),
          ),
        });
        if (
          pending?.deletionRequestedBy !== context.userId &&
          (!membership || !["owner", "admin"].includes(membership.role))
        )
          return err("Only an organization owner or admin can delete an app.");
        const [currentApp] = await currentDb
          .select({ id: app.id, name: app.name })
          .from(app)
          .where(
            and(
              eq(app.id, validated.data.id),
              eq(app.organizationId, context.organizationId),
              pending?.deletionRequestedBy === context.userId ||
                membership?.role === "owner"
                ? undefined
                : appAccessCondition(db, context),
            ),
          )
          .for("update");
        if (!currentApp) return err("App not found.");
        if (validated.data.name !== currentApp.name)
          return err("The app name does not match.");

        if (prepare) {
          await currentDb
            .update(app)
            .set({
              deletionRequestedAt: new Date(),
              deletionRequestedBy: context.userId,
            })
            .where(eq(app.id, currentApp.id));
          return ok({ id: currentApp.id });
        }

        // Ingest flushes keep shared row locks through their ClickHouse writes.
        // This exclusive lock waits for accepted writes and blocks later flushes
        // until the app is deleted; those flushes then discard its buffered rows.
        await deleteAppData(currentApp.id);
        await currentDb.delete(app).where(eq(app.id, currentApp.id));
        return ok({ id: currentApp.id });
      };
      if (!tx) {
        const prepared = await db.transaction((currentDb) =>
          remove(currentDb, true),
        );
        if (!prepared.success) return prepared;
        deletionStarted = true;
      }
      const result = tx
        ? await remove(tx)
        : await db.transaction((currentDb) => remove(currentDb));
      if (result.success && !tx)
        logger.info("deleteApp: app deleted", {
          appId: result.data.id,
          organizationId: context.organizationId,
          userId: context.userId,
          durationMs: Date.now() - startedAt,
        });
      return result;
    } catch (error) {
      // The organization transaction owns error handling and committed logging.
      if (tx) throw error;
      recordError(error);
      if (deletionStarted)
        logger.warn("deleteApp: cleanup scheduled for retry", {
          organizationId: context.organizationId,
          errorCategory: error instanceof Error ? error.name : "unknown",
          durationMs: Date.now() - startedAt,
        });
      else logger.error("deleteApp: failed to start deletion", error as Error);
      return err(
        deletionStarted
          ? "App deletion started. Cleanup will retry automatically."
          : "Failed to delete app. Please try again.",
      );
    }
  };

export { createDeleteApp };
