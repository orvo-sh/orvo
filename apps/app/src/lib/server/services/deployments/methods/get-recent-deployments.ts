import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { deployment } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { getRecentDeploymentsInputSchema } from "../schema";
import { buildCommitUrl } from "./shared";

const createGetRecentDeployments =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof getRecentDeploymentsInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getRecentDeploymentsInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    const { before, windowMinutes, services, limit } = validated.data;

    try {
      const start = new Date(before.getTime() - windowMinutes * 60_000);
      const baseConditions = [
        eq(deployment.appId, context.appId),
        gte(deployment.deployedAt, start),
        lte(deployment.deployedAt, before),
      ];

      let rows = await db
        .select()
        .from(deployment)
        .where(
          services?.length
            ? and(...baseConditions, inArray(deployment.service, services))
            : and(...baseConditions),
        )
        .orderBy(desc(deployment.deployedAt), desc(deployment.id))
        .limit(limit);

      let matchedService = true;
      if (rows.length === 0 && services?.length) {
        matchedService = false;
        rows = await db
          .select()
          .from(deployment)
          .where(and(...baseConditions))
          .orderBy(desc(deployment.deployedAt), desc(deployment.id))
          .limit(limit);
      }

      return ok({
        matchedService,
        deployments: rows.map((row) => ({
          ...row,
          commitUrl: buildCommitUrl(row.repositoryUrl, row.commitSha),
        })),
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getRecentDeployments: failed to load recent deployments",
        error as Error,
      );
      return err("Failed to load recent deployments.");
    }
  };

export { createGetRecentDeployments };
