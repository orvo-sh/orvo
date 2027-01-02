import { recordError } from "$lib/instrumentation";
import { statusPage } from "@repo/db/schema";
import { err, ok } from "@repo/utils";
import { asc, eq } from "drizzle-orm";
import { statusPageUrl } from "../shared";
import { type StatusPageDeps, describePublishState } from "./shared";

const activeDomainUrl = (domains: { hostname: string; status: string }[]) => {
  const active = domains.find((domain) => domain.status === "active");
  return active ? `https://${active.hostname}` : null;
};

const createListStatusPages =
  ({ db, logger, config }: StatusPageDeps) =>
  async (context: { appId: string }) => {
    try {
      const pages = await db.query.statusPage.findMany({
        where: eq(statusPage.appId, context.appId),
        orderBy: [asc(statusPage.title)],
        with: {
          components: { columns: { id: true } },
          domains: { columns: { hostname: true, status: true } },
        },
      });
      return ok({
        pages: pages.map((page) => ({
          id: page.id,
          title: page.title,
          slug: page.slug,
          visibility: page.visibility,
          publishState: describePublishState(page),
          publishedAt: page.publishedAt,
          componentCount: page.components.length,
          url:
            activeDomainUrl(page.domains) ?? statusPageUrl(config, page.slug),
        })),
        publishingEnabled: config.publishingEnabled,
        domain: config.domain,
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "listStatusPages: failed to load status pages",
        error as Error,
      );
      return err("Failed to load status pages.");
    }
  };

export { createListStatusPages };
