import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { deployment, incident } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { getDeploymentInputSchema } from "../schema";
import { buildCommitUrl } from "./shared";

const createGetDeployment =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof getDeploymentInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getDeploymentInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const row = await db.query.deployment.findFirst({
        where: and(
          eq(deployment.id, validated.data.id),
          eq(deployment.appId, context.appId),
        ),
      });

      if (!row) {
        return err("Deployment not found.", "not_found");
      }

      const windowStart = new Date(row.deployedAt.getTime() - 30 * 60_000);
      const windowEnd = new Date(row.deployedAt.getTime() + 2 * 60 * 60_000);

      const relatedIncidents = await db
        .select({
          id: incident.id,
          title: incident.title,
          severity: incident.severity,
          status: incident.status,
          serviceName: incident.serviceName,
          openedAt: incident.openedAt,
          resolvedAt: incident.resolvedAt,
          dismissedAt: incident.dismissedAt,
        })
        .from(incident)
        .where(
          and(
            eq(incident.appId, context.appId),
            gte(incident.openedAt, windowStart),
            lte(incident.openedAt, windowEnd),
          ),
        )
        .orderBy(
          desc(
            sql`case when ${incident.serviceName} = ${row.service} then 1 else 0 end`,
          ),
          desc(incident.openedAt),
        )
        .limit(10);

      return ok({
        deployment: {
          ...row,
          commitUrl: buildCommitUrl(row.repositoryUrl, row.commitSha),
        },
        relatedIncidents,
      });
    } catch (error) {
      recordError(error);
      logger.error("getDeployment: failed to load deployment", error as Error);
      return err("Failed to load deployment.");
    }
  };

export { createGetDeployment };
