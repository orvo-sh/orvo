import type { DB, Tx } from "@repo/db";
import { statusPage, statusPageComponent } from "@repo/db/schema";
import { generateRandomString } from "@repo/utils";
import { and, eq, inArray, sql } from "drizzle-orm";

type StatusPagesConfig = {
  domain: string | null;
  baseUrl: string | null;
  cnameTarget: string | null;
  cloudflare: { zoneId: string; apiToken: string } | null;
  publishingEnabled: boolean;
};

const newPublicKey = () => generateRandomString(12);

/** The address a page is served at before any custom domain, or null when no host is configured. */
const statusPageUrl = (
  config: Pick<StatusPagesConfig, "domain" | "baseUrl">,
  slug: string,
) =>
  config.domain
    ? `https://${slug}.${config.domain}`
    : config.baseUrl
      ? `${config.baseUrl.replace(/\/+$/u, "")}/s/${slug}`
      : null;

/** Marks a page as changed; the publisher writes it on its next minute tick. */
const bumpStatusPage = (db: DB | Tx, pageId: string, userId?: string) =>
  db
    .update(statusPage)
    .set({
      revision: sql`${statusPage.revision} + 1`,
      ...(userId ? { updatedBy: userId } : {}),
    })
    .where(eq(statusPage.id, pageId));

/** Marks every page that shows this monitor as changed, e.g. after it goes down or is paused. */
const bumpStatusPagesForMonitor = (db: DB | Tx, monitorId: string) =>
  db
    .update(statusPage)
    .set({ revision: sql`${statusPage.revision} + 1` })
    .where(
      inArray(
        statusPage.id,
        db
          .select({ id: statusPageComponent.pageId })
          .from(statusPageComponent)
          .where(eq(statusPageComponent.monitorId, monitorId)),
      ),
    );

const loadOwnedPage = (db: DB | Tx, pageId: string, appId: string) =>
  db.query.statusPage.findFirst({
    where: and(eq(statusPage.id, pageId), eq(statusPage.appId, appId)),
  });

/** True when another page already uses the slug (unique across all of Orvo). */
const isSlugTaken = async (db: DB, slug: string, exceptPageId?: string) => {
  const existing = await db.query.statusPage.findFirst({
    columns: { id: true },
    where: eq(statusPage.slug, slug),
  });
  return Boolean(existing && existing.id !== exceptPageId);
};

export {
  bumpStatusPage,
  bumpStatusPagesForMonitor,
  isSlugTaken,
  loadOwnedPage,
  newPublicKey,
  statusPageUrl,
};
export type { StatusPagesConfig };
