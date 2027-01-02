import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { uptimeMonitor } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { decideUptimeStatus } from "@repo/uptime-core";
import { err, ok } from "@repo/utils";
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";

import type { IncidentService } from "../../incident";
import {
  buildUptimeIncidentSourceKey,
  insertUptimeDeliveries,
  type RegionEvidence,
} from "../shared";
import { bumpStatusPagesForMonitor } from "../../status-page/shared";

/** A region that has not reported for this many intervals no longer counts towards a decision. */
const STALE_AFTER_INTERVALS = 3;
/**
 * A change decided only from results older than this is history arriving after an outage on our
 * side: the incident is recorded, but nobody is paged for something that may be long over.
 */
const NOTIFY_WITHIN_MS = 10 * 60 * 1000;

/**
 * Re-decides every unpaused monitor that has results it has not judged yet. Status changes open or
 * resolve the monitor's incident and queue notifications in the same transaction, guarded on the
 * status read, so two workers never both act on one change.
 */
const createEvaluateUptimeMonitors =
  ({
    db,
    logger,
    incidentService,
    hasBillingAccess,
    config,
  }: {
    db: DB;
    logger: Logger;
    incidentService: Pick<
      IncidentService,
      "openOrGetIncident" | "recoverSourceIncident"
    >;
    hasBillingAccess: (appId: string) => Promise<boolean>;
    config: { appBaseUrl: string };
  }) =>
  async () => {
    try {
      const monitors = await db.query.uptimeMonitor.findMany({
        where: and(
          isNull(uptimeMonitor.pausedAt),
          isNotNull(uptimeMonitor.lastCheckedAt),
          or(
            isNull(uptimeMonitor.lastEvaluatedAt),
            sql`${uptimeMonitor.lastCheckedAt} > ${uptimeMonitor.lastEvaluatedAt}`,
          ),
        ),
        with: { regions: true },
      });

      const now = new Date();
      const billing = new Map<string, boolean>();
      let changed = 0;
      let wentDown = 0;

      for (const monitor of monitors) {
        if (!billing.has(monitor.appId))
          billing.set(monitor.appId, await hasBillingAccess(monitor.appId));
        if (!billing.get(monitor.appId)) continue;

        // Only regions measuring the current settings count.
        const regions = monitor.regions.filter(
          (region) => region.revision === monitor.revision,
        );
        const next = decideUptimeStatus({
          previous: monitor.status,
          regions: regions.map((region) => ({
            region: region.region,
            consecutiveFailures: region.consecutiveFailures,
            consecutiveSuccesses: region.consecutiveSuccesses,
            lastCheckedAt: region.lastCheckedAt,
            lastDurationMs: region.lastDurationMs,
          })),
          failuresToDown: monitor.failuresToDown,
          successesToUp: monitor.successesToUp,
          degradedAfterMs: monitor.degradedAfterMs,
          staleAfterMs: monitor.intervalSeconds * 1000 * STALE_AFTER_INTERVALS,
          now,
        });

        const evidence: RegionEvidence[] = regions.map((region) => ({
          region: region.region,
          colo: region.colo,
          ok: region.lastOk,
          statusCode: region.lastStatusCode,
          durationMs: region.lastDurationMs,
          error: region.lastError,
          checkedAt: region.lastCheckedAt.toISOString(),
        }));
        const newest = Math.max(
          ...regions.map((region) => region.lastCheckedAt.getTime()),
          0,
        );
        const notify = now.getTime() - newest <= NOTIFY_WITHIN_MS;
        const wasDown = monitor.status === "down";
        const isDown = next === "down";

        const applied = await db.transaction(async (tx) => {
          const rows = await tx
            .update(uptimeMonitor)
            .set({
              status: next,
              lastEvaluatedAt: now,
              ...(next !== monitor.status ? { statusChangedAt: now } : {}),
            })
            .where(
              and(
                eq(uptimeMonitor.id, monitor.id),
                eq(uptimeMonitor.status, monitor.status),
              ),
            )
            .returning({ id: uptimeMonitor.id });
          if (rows.length > 0 && next !== monitor.status) {
            await bumpStatusPagesForMonitor(tx, monitor.id);
          }
          if (
            rows.length === 0 ||
            next === monitor.status ||
            wasDown === isDown
          ) {
            return rows.length > 0 && next !== monitor.status;
          }

          const sourceKey = buildUptimeIncidentSourceKey(monitor.id);
          if (isDown) {
            const opened = await incidentService.openOrGetIncident(
              {
                appId: monitor.appId,
                sourceType: "uptime",
                sourceId: monitor.id,
                sourceKey,
                type: "uptime_down",
                title: monitor.name,
                severity: "critical",
                entityType: "app",
                entityId: monitor.appId,
                sourceSnapshot: {
                  uptimeMonitorId: monitor.id,
                  monitorName: monitor.name,
                  url: monitor.url,
                  method: monitor.method,
                  intervalSeconds: monitor.intervalSeconds,
                  regions: evidence,
                },
                triggerEventType: "uptime.down",
                now,
                lastObservedAt: now,
                lastNotifiedAt: notify ? now : null,
                openMetadata: { uptimeMonitorId: monitor.id },
                triggerMetadata: {
                  uptimeMonitorId: monitor.id,
                  regions: evidence,
                },
              },
              tx,
            );
            if (notify && opened?.opened && opened.incident) {
              await insertUptimeDeliveries(tx, {
                monitor,
                incidentId: opened.incident.id,
                eventType: "uptime.down",
                now,
                appBaseUrl: config.appBaseUrl,
                regions: evidence,
              });
            }
          } else {
            const recovered = await incidentService.recoverSourceIncident(
              {
                appId: monitor.appId,
                sourceKey,
                now,
                eventType: "uptime.recovered",
                eventMetadata: {
                  uptimeMonitorId: monitor.id,
                  regions: evidence,
                },
              },
              tx,
            );
            if (
              notify &&
              recovered?.mode === "resolved_open" &&
              recovered.incident
            ) {
              await insertUptimeDeliveries(tx, {
                monitor,
                incidentId: recovered.incident.id,
                eventType: "uptime.recovered",
                now,
                appBaseUrl: config.appBaseUrl,
                regions: evidence,
              });
            }
          }
          return true;
        });

        if (applied) changed += 1;
        if (applied && isDown && !wasDown) wentDown += 1;
      }

      if (changed > 0) {
        logger.info("evaluateUptimeMonitors: uptime monitor states updated", {
          changed,
          wentDown,
        });
      }
      return ok({ evaluated: monitors.length, changed, wentDown });
    } catch (error) {
      recordError(error);
      logger.error(
        "evaluateUptimeMonitors: failed to evaluate uptime monitors",
        error as Error,
      );
      return err("Failed to evaluate uptime monitors.");
    }
  };

export { createEvaluateUptimeMonitors };
