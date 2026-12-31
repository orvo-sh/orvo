import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { deployment } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, asc, count, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { resolveTimeFilter } from "../../shared/time-filter";
import { listDeploymentsInputSchema } from "../schema";
import { buildCommitUrl } from "./shared";

const createListDeployments =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (
    input: z.input<typeof listDeploymentsInputSchema>,
    context: { appId: string },
  ) => {
    const validated = listDeploymentsInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    const { page, pageSize, service, environment, status, time } =
      validated.data;

    try {
      const baseConditions = [eq(deployment.appId, context.appId)];

      if (service) {
        baseConditions.push(eq(deployment.service, service));
      }
      if (environment) {
        baseConditions.push(eq(deployment.environment, environment));
      }
      if (time) {
        const { startAtUtc, endAtUtc } = resolveTimeFilter(time);
        baseConditions.push(
          gte(deployment.deployedAt, startAtUtc),
          lte(deployment.deployedAt, endAtUtc),
        );
      }

      const listConditions = status
        ? [...baseConditions, eq(deployment.status, status)]
        : baseConditions;

      const [
        rows,
        totalRows,
        statusCountRows,
        distinctServices,
        distinctEnvironments,
      ] = await Promise.all([
        db
          .select()
          .from(deployment)
          .where(and(...listConditions))
          .orderBy(desc(deployment.deployedAt), desc(deployment.id))
          .limit(pageSize)
          .offset((page - 1) * pageSize),
        db
          .select({ count: count() })
          .from(deployment)
          .where(and(...listConditions)),
        db
          .select({
            status: deployment.status,
            count: count(),
          })
          .from(deployment)
          .where(and(...baseConditions))
          .groupBy(deployment.status),
        db
          .selectDistinct({ service: deployment.service })
          .from(deployment)
          .where(eq(deployment.appId, context.appId))
          .orderBy(asc(deployment.service)),
        db
          .selectDistinct({ environment: deployment.environment })
          .from(deployment)
          .where(eq(deployment.appId, context.appId))
          .orderBy(asc(deployment.environment)),
      ]);

      const statusCounts = {
        all: 0,
        success: 0,
        failed: 0,
        in_progress: 0,
        rolled_back: 0,
      };
      for (const row of statusCountRows) {
        const value = Number(row.count);
        statusCounts[row.status] = value;
        statusCounts.all += value;
      }

      const total = Number(totalRows[0]?.count ?? 0);

      return ok({
        deployments: rows.map((row) => ({
          ...row,
          commitUrl: buildCommitUrl(row.repositoryUrl, row.commitSha),
        })),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        statusCounts,
        facets: {
          services: distinctServices.map((item) => item.service),
          environments: distinctEnvironments.map((item) => item.environment),
        },
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "listDeployments: failed to list deployments",
        error as Error,
      );
      return err("Failed to load deployments.");
    }
  };

export { createListDeployments };
