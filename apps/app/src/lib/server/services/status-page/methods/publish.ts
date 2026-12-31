import { recordError } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import {
  statusPage,
  statusPageComponent,
  statusPageDomain,
  statusPagePost,
  uptimeMonitor,
} from "@repo/db/schema";
import {
  statusKeys,
  type StatusHeartbeat,
  type StatusRoute,
} from "@repo/uptime-core";
import { err, ok } from "@repo/utils";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";

import { quote, toDateTime64 } from "../../shared/query-builders";
import { buildStatusPageSnapshot } from "../snapshot";
import type { StatusPageDeps } from "./pages";
import { syncPendingDomains } from "./domains";

/** Every page is rewritten at least this often, so its history bars roll over each day. */
const REPUBLISH_EVERY_MS = 15 * 60_000;
/** Snapshots stay cached in the browser and at the edge briefly; freshness is checked on render. */
const SNAPSHOT_CACHE_CONTROL = "public, max-age=30";

const loadDailyChecks = async (
  clickhouse: ClickHouse,
  appId: string,
  monitorIds: string[],
  historyDays: number,
  now: Date,
) => {
  const daily = new Map<string, Map<string, { total: number; ok: number }>>();
  if (monitorIds.length === 0) return daily;
  const since = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      (historyDays - 1) * 86_400_000,
  );
  const result = await clickhouse.query({
    format: "JSONEachRow",
    query: `
      SELECT monitor_id, toString(toDate(checked_at, 'UTC')) AS day, count() AS total, countIf(ok) AS passed
      FROM uptime_checks
      WHERE app_id = ${quote(appId)}
        AND monitor_id IN (${monitorIds.map(quote).join(", ")})
        AND checked_at >= ${toDateTime64(since)}
      GROUP BY monitor_id, day
    `,
  });
  const rows = (await result.json()) as unknown as {
    monitor_id: string;
    day: string;
    total: number | string;
    passed: number | string;
  }[];
  for (const row of rows) {
    const days = daily.get(row.monitor_id) ?? new Map();
    days.set(row.day, { total: Number(row.total), ok: Number(row.passed) });
    daily.set(row.monitor_id, days);
  }
  return daily;
};

const createPublishStatusPages =
  (deps: StatusPageDeps & { clickhouse: ClickHouse }) => async () => {
    const { db, clickhouse, storage, logger } = deps;
    if (!storage) return ok({ published: 0, skipped: "no bucket configured" });

    const now = new Date();
    try {
      const domains = await syncPendingDomains(deps, now);

      const due = await db.query.statusPage.findMany({
        where: or(
          // Public pages that changed or are due their periodic rewrite.
          and(
            eq(statusPage.visibility, "public"),
            or(
              gt(statusPage.revision, statusPage.publishedRevision),
              isNull(statusPage.publishedAt),
              lt(
                statusPage.publishedAt,
                new Date(now.getTime() - REPUBLISH_EVERY_MS),
              ),
            ),
          ),
          // Pages taken back to draft that still have a live address.
          and(
            eq(statusPage.visibility, "draft"),
            isNotNull(statusPage.publishedSlug),
          ),
        ),
        with: {
          components: {
            orderBy: [asc(statusPageComponent.position)],
            with: {
              monitor: { columns: { id: true, status: true, pausedAt: true } },
            },
          },
          posts: {
            orderBy: [desc(statusPagePost.createdAt)],
            limit: 200,
            with: { updates: true },
          },
          domains: { where: eq(statusPageDomain.status, "active") },
        },
      });

      let published = 0;
      let unpublished = 0;
      let failed = 0;
      for (const page of due) {
        const revision = page.revision;
        const tombstone: StatusRoute = {
          state: "removed",
          at: now.toISOString(),
        };
        try {
          if (page.visibility === "draft") {
            await Promise.all([
              storage.putJson(statusKeys.slug(page.publishedSlug!), tombstone),
              ...page.domains.map((domain) =>
                storage.putJson(statusKeys.host(domain.hostname), tombstone),
              ),
            ]);
            await storage.delete(statusKeys.snapshot(page.id));
            await db
              .update(statusPage)
              .set({ publishedSlug: null, publishedRevision: revision })
              .where(eq(statusPage.id, page.id));
            unpublished += 1;
            continue;
          }

          const monitorIds = page.components
            .map((component) => component.monitor?.id)
            .filter((id): id is string => Boolean(id));
          const dailyChecks = await loadDailyChecks(
            clickhouse,
            page.appId,
            monitorIds,
            page.historyDays,
            now,
          );
          const snapshot = buildStatusPageSnapshot({
            page: {
              title: page.title,
              description: page.description,
              logoUrl: page.logoUrl,
              websiteUrl: page.websiteUrl,
              theme: page.theme,
              accentColor: page.accentColor,
              historyDays: page.historyDays,
            },
            components: page.components.map((component) => ({
              id: component.id,
              publicKey: component.publicKey,
              displayName: component.displayName,
              description: component.description,
              groupName: component.groupName,
              manualStatus: component.manualStatus,
              monitor: component.monitor
                ? {
                    id: component.monitor.id,
                    status: component.monitor.status,
                    paused: component.monitor.pausedAt !== null,
                  }
                : null,
            })),
            posts: page.posts.map((post) => ({
              ...post,
              updates: post.updates.map((update) => ({
                status: update.status,
                body: update.body,
                createdAt: update.createdAt,
              })),
            })),
            dailyChecks,
            now,
          });

          // Snapshot first, then the addresses that point at it.
          await storage.putJson(
            statusKeys.snapshot(page.id),
            snapshot,
            SNAPSHOT_CACHE_CONTROL,
          );
          const route: StatusRoute = { state: "active", pageId: page.id };
          await Promise.all([
            storage.putJson(statusKeys.slug(page.slug), route),
            ...page.domains.map((domain) =>
              storage.putJson(statusKeys.host(domain.hostname), route),
            ),
            ...(page.publishedSlug && page.publishedSlug !== page.slug
              ? [
                  storage.putJson(
                    statusKeys.slug(page.publishedSlug),
                    tombstone,
                  ),
                ]
              : []),
          ]);
          await db
            .update(statusPage)
            .set({
              publishedRevision: revision,
              publishedAt: now,
              publishedSlug: page.slug,
            })
            .where(eq(statusPage.id, page.id));
          published += 1;
        } catch (error) {
          failed += 1;
          recordError(error);
          logger.error(
            `publishStatusPages: page ${page.id} failed to publish`,
            error as Error,
          );
        }
      }

      // Written last, and only after a run that reached the bucket: it vouches for every page.
      const [probes] = await db
        .select({ at: sql<Date | null>`max(${uptimeMonitor.lastCheckedAt})` })
        .from(uptimeMonitor)
        .where(isNull(uptimeMonitor.pausedAt));
      const heartbeat: StatusHeartbeat = {
        at: now.toISOString(),
        probesSeenAt: probes?.at ? new Date(probes.at).toISOString() : null,
      };
      await storage.putJson(statusKeys.heartbeat, heartbeat);

      if (published + unpublished + failed > 0 || domains.activated > 0) {
        logger.info("publishStatusPages: run finished", {
          published,
          unpublished,
          failed,
          pendingDomains: domains.pending,
          activatedDomains: domains.activated,
        });
      }
      return ok({ published, unpublished, failed });
    } catch (error) {
      recordError(error);
      logger.error("Failed to publish status pages", error as Error);
      return err("Failed to publish status pages.");
    }
  };

export { createPublishStatusPages };
