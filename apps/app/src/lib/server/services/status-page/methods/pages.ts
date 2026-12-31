import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import {
  statusPage,
  statusPageComponent,
  statusPageDomain,
  statusPagePost,
  uptimeMonitor,
} from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import type { Storage } from "@repo/storage";
import { statusKeys } from "@repo/uptime-core";
import { err, genId, ok } from "@repo/utils";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { CloudflareSaas } from "../domains";
import type { createPublishStatusPages } from "./publish";
import {
  createStatusPageInputSchema,
  setStatusPageVisibilityInputSchema,
  statusPageIdSchema,
  updateStatusPageInputSchema,
} from "../schema";
import {
  bumpStatusPage,
  isSlugTaken,
  loadOwnedPage,
  statusPageUrl,
  type StatusPagesConfig,
} from "../shared";

type Deps = {
  db: DB;
  logger: Logger;
  storage: Storage | null;
  cloudflare: CloudflareSaas | null;
  config: StatusPagesConfig;
};

const describePublishState = (page: {
  visibility: "draft" | "public";
  revision: number;
  publishedRevision: number;
  publishedAt: Date | null;
}) =>
  page.visibility === "draft"
    ? ("draft" as const)
    : page.publishedAt && page.publishedRevision >= page.revision
      ? ("live" as const)
      : ("publishing" as const);

const activeDomainUrl = (domains: { hostname: string; status: string }[]) => {
  const active = domains.find((domain) => domain.status === "active");
  return active ? `https://${active.hostname}` : null;
};

const createListStatusPages =
  ({ db, logger, config }: Deps) =>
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
      logger.error("Failed to load status pages", error as Error);
      return err("Failed to load status pages.");
    }
  };

const createGetStatusPage =
  ({ db, logger, config }: Deps) =>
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
      logger.error("Failed to load status page", error as Error);
      return err("Failed to load status page.");
    }
  };

const createCreateStatusPage =
  ({ db, logger }: Deps) =>
  async (
    input: z.input<typeof createStatusPageInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = createStatusPageInputSchema.safeParse(input);
    if (!validated.success)
      return err(
        validated.error.issues[0]?.message ?? "Check the page details.",
      );
    try {
      if (await isSlugTaken(db, validated.data.slug))
        return err("That address is taken. Choose another.");
      const id = genId("stp");
      await db.insert(statusPage).values({
        id,
        appId: context.appId,
        title: validated.data.title,
        slug: validated.data.slug,
        createdBy: context.userId,
        updatedBy: context.userId,
      });
      logger.info("createStatusPage: status page created", {
        appId: context.appId,
        pageId: id,
      });
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error("Failed to create status page", error as Error);
      return err("Failed to create status page.");
    }
  };

const createUpdateStatusPage =
  ({ db, logger }: Deps) =>
  async (
    input: z.input<typeof updateStatusPageInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = updateStatusPageInputSchema.safeParse(input);
    if (!validated.success)
      return err(
        validated.error.issues[0]?.message ?? "Check the page details.",
      );
    const { id, ...fields } = validated.data;
    try {
      const page = await loadOwnedPage(db, id, context.appId);
      if (!page) return err("Status page not found.");
      if (
        fields.slug !== page.slug &&
        (await isSlugTaken(db, fields.slug, id))
      ) {
        return err("That address is taken. Choose another.");
      }
      await db
        .update(statusPage)
        .set({
          ...fields,
          revision: sql`${statusPage.revision} + 1`,
          updatedBy: context.userId,
        })
        .where(eq(statusPage.id, id));
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error("Failed to update status page", error as Error);
      return err("Failed to update status page.");
    }
  };

const createSetStatusPageVisibility =
  ({
    db,
    logger,
    storage,
    publish,
  }: Deps & { publish: ReturnType<typeof createPublishStatusPages> }) =>
  async (
    input: z.input<typeof setStatusPageVisibilityInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = setStatusPageVisibilityInputSchema.safeParse(input);
    if (!validated.success) return err(validated.error.message);
    try {
      const page = await loadOwnedPage(db, validated.data.id, context.appId);
      if (!page) return err("Status page not found.");
      await db
        .update(statusPage)
        .set({
          visibility: validated.data.visibility,
          updatedBy: context.userId,
        })
        .where(eq(statusPage.id, page.id));
      await bumpStatusPage(db, page.id);
      logger.info("setStatusPageVisibility: visibility changed", {
        pageId: page.id,
        visibility: validated.data.visibility,
      });
      const publication = storage
        ? await publish({ pageId: page.id, appId: context.appId })
        : null;
      return ok({
        visibility: validated.data.visibility,
        synced:
          publication?.success === true &&
          (validated.data.visibility === "public"
            ? publication.data.published > 0
            : publication.data.unpublished > 0),
      });
    } catch (error) {
      recordError(error);
      logger.error("Failed to change status page visibility", error as Error);
      return err("Failed to change status page visibility.");
    }
  };

/**
 * Deletes a page. Tombstones go out first so no cached copy can bring the page back; if the bucket
 * can't be written, nothing is deleted and the user can try again.
 */
const createDeleteStatusPage =
  ({ db, logger, storage, cloudflare }: Deps) =>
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
      logger.error("Failed to delete status page", error as Error);
      return err("Failed to delete status page. Try again.");
    }
  };

export {
  createCreateStatusPage,
  createDeleteStatusPage,
  createGetStatusPage,
  createListStatusPages,
  createSetStatusPageVisibility,
  createUpdateStatusPage,
};
export type { Deps as StatusPageDeps };
