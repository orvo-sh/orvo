import { recordError } from "$lib/instrumentation";
import { statusPage } from "@repo/db/schema";
import { statusKeys } from "@repo/uptime-core";
import { err, ok } from "@repo/utils";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { statusPageIdSchema } from "../schema";
import { type StatusPageDeps } from "./shared";

/**
 * Deletes a page. Tombstones go out first so no cached copy can bring the page back; if the bucket
 * can't be written, nothing is deleted and the user can try again.
 */
const createDeleteStatusPage =
  ({ db, logger, storage, cloudflare }: StatusPageDeps) =>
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
        with: { domains: true },
      });
      if (!page) return err("Status page not found.");

      if (storage) {
        const tombstone = {
          state: "removed" as const,
          at: new Date().toISOString(),
        };
        const slugs = new Set(
          [page.slug, page.publishedSlug].filter((slug): slug is string =>
            Boolean(slug),
          ),
        );
        await Promise.all([
          ...[...slugs].map((slug) =>
            storage.putJson(statusKeys.slug(slug), tombstone),
          ),
          ...page.domains.map((domain) =>
            storage.putJson(statusKeys.host(domain.hostname), tombstone),
          ),
        ]);
        await storage.delete(statusKeys.snapshot(page.id));
      }
      if (cloudflare) {
        await Promise.all(
          page.domains
            .filter((domain) => domain.cloudflareHostnameId)
            .map((domain) => cloudflare.remove(domain.cloudflareHostnameId!)),
        );
      }
      await db.delete(statusPage).where(eq(statusPage.id, page.id));
      logger.info("deleteStatusPage: status page deleted", {
        appId: context.appId,
        pageId: page.id,
      });
      return ok({ id: page.id });
    } catch (error) {
      recordError(error);
      logger.error(
        "deleteStatusPage: failed to delete status page",
        error as Error,
      );
      return err("Failed to delete status page. Try again.");
    }
  };

export { createDeleteStatusPage };
