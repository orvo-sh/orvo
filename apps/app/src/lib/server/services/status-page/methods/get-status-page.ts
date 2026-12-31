import { recordError } from "$lib/instrumentation";
import {
  statusPage,
  statusPageComponent,
  statusPageDomain,
  statusPagePost,
  uptimeMonitor,
} from "@repo/db/schema";
import { err, ok } from "@repo/utils";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { statusPageIdSchema } from "../schema";
import { statusPageUrl } from "../shared";
import { type StatusPageDeps, describePublishState } from "./shared";

const createGetStatusPage =
  ({ db, logger, config }: StatusPageDeps) =>
  async (
    input: z.input<typeof statusPageIdSchema>,
    context: { appId: string },
  ) => {
    const id = statusPageIdSchema.safeParse(input);
    if (!id.success) return err(id.error.message);
    try {
      const page = await db.query.statusPage.findFirst({
        where: and(
          eq(statusPage.id, id.data),
          eq(statusPage.appId, context.appId),
        ),
        with: {
          components: {
            orderBy: [asc(statusPageComponent.position)],
            with: {
              monitor: {
                columns: { id: true, name: true, status: true, pausedAt: true },
              },
            },
          },
          posts: {
            orderBy: [desc(statusPagePost.createdAt)],
            limit: 100,
            with: {
              updates: {
                orderBy: (update, { desc: byDesc }) => [
                  byDesc(update.createdAt),
                ],
              },
            },
          },
          domains: { orderBy: [asc(statusPageDomain.createdAt)] },
        },
      });
      if (!page) return err("Status page not found.", "not_found");

      const monitors = await db.query.uptimeMonitor.findMany({
        columns: { id: true, name: true, status: true, pausedAt: true },
        where: eq(uptimeMonitor.appId, context.appId),
        orderBy: [asc(uptimeMonitor.name)],
      });

      return ok({
        page: {
          ...page,
          publishState: describePublishState(page),
          defaultUrl: statusPageUrl(config, page.slug),
          domains: page.domains.map((domain) => ({
            id: domain.id,
            hostname: domain.hostname,
            status: domain.status,
            statusDetail: domain.statusDetail,
            createdAt: domain.createdAt,
            activatedAt: domain.activatedAt,
            records: [
              {
                type: "CNAME",
                name: domain.hostname,
                value: config.cnameTarget ?? "your status host",
              },
              {
                type: "TXT",
                name: `_orvo-challenge.${domain.hostname}`,
                value: domain.verificationToken,
              },
            ],
          })),
        },
        monitors,
        settings: {
          publishingEnabled: config.publishingEnabled,
          customDomainsEnabled: config.cnameTarget !== null,
          domain: config.domain,
        },
      });
    } catch (error) {
      recordError(error);
      logger.error("getStatusPage: failed to load status page", error as Error);
      return err("Failed to load status page.");
    }
  };

export { createGetStatusPage };
