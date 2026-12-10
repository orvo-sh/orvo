import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { agentInstallation } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

const createGetHosts =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (context: { appId: string }) => {
    try {
      const displayName = sql<string>`coalesce(nullif(${agentInstallation.displayName}, ''), ${agentInstallation.hostName})`;
      const hosts = await db
        .select({
          id: agentInstallation.id,
          hostId: agentInstallation.hostId,
          displayName,
          hostName: agentInstallation.hostName,
          environment: agentInstallation.environment,
          operatingSystem: agentInstallation.operatingSystem,
          architecture: agentInstallation.architecture,
          createdAt: agentInstallation.createdAt,
        })
        .from(agentInstallation)
        .where(
          and(
            eq(agentInstallation.appId, context.appId),
            isNull(agentInstallation.revokedAt),
          ),
        )
        .orderBy(asc(sql`lower(${displayName})`), asc(agentInstallation.id));

      return ok({ hosts });
    } catch (error) {
      recordError(error);
      logger.error("getHosts: failed to get hosts", error as Error);
      return err("Failed to get hosts.");
    }
  };

export { createGetHosts };
