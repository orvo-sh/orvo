import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { uptimeMonitor } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { getUptimeMonitorInputSchema } from "../schema";
import {
  shapeUptimeMonitor,
  uptimeMonitorDetails,
} from "./list-uptime-monitors";

const createGetUptimeMonitor =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof getUptimeMonitorInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getUptimeMonitorInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }
    try {
      const monitor = await db.query.uptimeMonitor.findFirst({
        where: and(
          eq(uptimeMonitor.id, validated.data),
          eq(uptimeMonitor.appId, context.appId),
        ),
        with: uptimeMonitorDetails,
      });
      return monitor
        ? ok({ monitor: shapeUptimeMonitor(monitor) })
        : err("Uptime monitor not found.", "not_found");
    } catch (error) {
      recordError(error);
      logger.error(
        "getUptimeMonitor: failed to load uptime monitor",
        error as Error,
      );
      return err("Failed to load uptime monitor.");
    }
  };

export { createGetUptimeMonitor };
