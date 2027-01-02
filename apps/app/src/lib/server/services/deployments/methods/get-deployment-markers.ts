import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { deployment } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { resolveTimeFilter } from "../../shared/time-filter";
import { getDeploymentMarkersInputSchema } from "../schema";
import { buildCommitUrl } from "./shared";

const createGetDeploymentMarkers =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof getDeploymentMarkersInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getDeploymentMarkersInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    const { time, services, environments, limit } = validated.data;

    try {
      const { startAtUtc, endAtUtc } = resolveTimeFilter(time);
      const conditions = [
        eq(deployment.appId, context.appId),
        gte(deployment.deployedAt, startAtUtc),
        lte(deployment.deployedAt, endAtUtc),
      ];

      if (services?.length) {
        conditions.push(inArray(deployment.service, services));
      }
      if (environments?.length) {
        conditions.push(inArray(deployment.environment, environments));
      }

      const rows = await db
        .select({
          id: deployment.id,
          service: deployment.service,
          environment: deployment.environment,
          version: deployment.version,
          commitSha: deployment.commitSha,
          commitMessage: deployment.commitMessage,
          repositoryUrl: deployment.repositoryUrl,
          author: deployment.author,
          authorAvatarUrl: deployment.authorAvatarUrl,
          status: deployment.status,
          deployedAt: deployment.deployedAt,
        })
        .from(deployment)
        .where(and(...conditions))
        .orderBy(asc(deployment.deployedAt), asc(deployment.id))
        .limit(limit);

      return ok({
        markers: rows.map((row) => ({
          ...row,
          commitUrl: buildCommitUrl(row.repositoryUrl, row.commitSha),
        })),
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getDeploymentMarkers: failed to load deployment markers",
        error as Error,
      );
      return err("Failed to load deployment markers.");
    }
  };

export { createGetDeploymentMarkers };
