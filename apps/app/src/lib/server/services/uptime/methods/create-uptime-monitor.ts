import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { uptimeMonitor, uptimeMonitorDestination } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, genId, ok } from "@repo/utils";
import { z } from "zod";

import { createUptimeMonitorInputSchema } from "../schema";
import { uniqueValues } from "../shared";

const createCreateUptimeMonitor =
  ({
    db,
    logger,
    loadDestinations,
  }: {
    db: DB;
    logger: Logger;
    loadDestinations: (
      appId: string,
      destinationIds: string[],
    ) => Promise<
      | { success: true; data: { destinations: unknown[] } }
      | { success: false; error: string }
    >;
  }) =>
  async (
    input: z.input<typeof createUptimeMonitorInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = createUptimeMonitorInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const { destinationIds: requestedDestinationIds, ...fields } =
        validated.data;
      const destinationIds = uniqueValues(requestedDestinationIds);
      const destinations = await loadDestinations(
        context.appId,
        destinationIds,
      );
      if (!destinations.success) {
        return destinations;
      }

      const id = genId("upm");
      await db.transaction(async (tx) => {
        await tx.insert(uptimeMonitor).values({
          ...fields,
          id,
          appId: context.appId,
          createdBy: context.userId,
          updatedBy: context.userId,
        });
        if (destinationIds.length > 0) {
          await tx.insert(uptimeMonitorDestination).values(
            destinationIds.map((destinationId) => ({
              uptimeMonitorId: id,
              destinationId,
            })),
          );
        }
      });

      logger.info("createUptimeMonitor: uptime monitor created", {
        appId: context.appId,
        userId: context.userId,
        monitorId: id,
      });
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error(
        "createUptimeMonitor: failed to create uptime monitor",
        error as Error,
      );
      return err("Failed to create uptime monitor.");
    }
  };

export { createCreateUptimeMonitor };
