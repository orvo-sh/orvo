import { recordError } from "$lib/instrumentation";
import { statusPageComponent, uptimeMonitor } from "@repo/db/schema";
import { err, genId, ok } from "@repo/utils";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { z } from "zod";
import { saveStatusPageComponentsInputSchema } from "../schema";
import { bumpStatusPage, loadOwnedPage, newPublicKey } from "../shared";

import { type StatusPageDeps } from "./shared";

/** Replaces the page's component list in the given order, keeping each kept component's public key. */
const createSaveStatusPageComponents =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof saveStatusPageComponentsInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = saveStatusPageComponentsInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Check the components.");
    const { pageId, components } = validated.data;
    try {
      const page = await loadOwnedPage(db, pageId, context.appId);
      if (!page) return err("Status page not found.");

      const monitorIds = [
        ...new Set(
          components.map((item) => item.monitorId).filter((id) => id !== null),
        ),
      ];
      if (monitorIds.length > 0) {
        const owned = await db
          .select({ id: uptimeMonitor.id })
          .from(uptimeMonitor)
          .where(
            and(
              eq(uptimeMonitor.appId, context.appId),
              inArray(uptimeMonitor.id, monitorIds),
            ),
          );
        if (owned.length !== monitorIds.length)
          return err("One of the monitors no longer exists.");
      }

      await db.transaction(async (tx) => {
        const existing = await tx
          .select({ id: statusPageComponent.id })
          .from(statusPageComponent)
          .where(eq(statusPageComponent.pageId, pageId));
        const existingIds = new Set(existing.map((row) => row.id));
        const keptIds = components
          .map((item) => item.id)
          .filter((id): id is string => Boolean(id && existingIds.has(id)));

        await tx
          .delete(statusPageComponent)
          .where(
            keptIds.length > 0
              ? and(
                  eq(statusPageComponent.pageId, pageId),
                  notInArray(statusPageComponent.id, keptIds),
                )
              : eq(statusPageComponent.pageId, pageId),
          );

        for (const [position, item] of components.entries()) {
          const fields = {
            displayName: item.displayName,
            description: item.description,
            groupName: item.groupName,
            monitorId: item.monitorId,
            manualStatus: item.manualStatus,
            position,
          };
          if (item.id && existingIds.has(item.id)) {
            await tx
              .update(statusPageComponent)
              .set(fields)
              .where(eq(statusPageComponent.id, item.id));
          } else {
            await tx.insert(statusPageComponent).values({
              ...fields,
              id: genId("spc"),
              pageId,
              publicKey: newPublicKey(),
            });
          }
        }
        await bumpStatusPage(tx, pageId, context.userId);
      });
      return ok({ count: components.length });
    } catch (error) {
      recordError(error);
      logger.error(
        "saveStatusPageComponents: failed to save status page components",
        error as Error,
      );
      return err("Failed to save components.");
    }
  };

export { createSaveStatusPageComponents };
