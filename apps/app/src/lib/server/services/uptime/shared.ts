import type { DB, Tx } from "@repo/db";
import {
  app,
  notificationDelivery,
  uptimeMonitor,
  uptimeMonitorDestination,
} from "@repo/db/schema";
import { genId } from "@repo/utils";
import { eq } from "drizzle-orm";

const buildUptimeIncidentSourceKey = (monitorId: string) =>
  `uptime:${monitorId}:down`;

const buildIncidentUrl = (
  appBaseUrl: string,
  appId: string,
  incidentId: string,
) =>
  new URL(
    `/a/${encodeURIComponent(appId)}/incidents/${encodeURIComponent(incidentId)}`,
    appBaseUrl,
  ).toString();

/** The latest result per region, as shown in notifications: where it ran and what it saw. Never a body. */
type RegionEvidence = {
  region: string;
  colo: string;
  ok: boolean;
  statusCode: number | null;
  durationMs: number;
  error: string | null;
  checkedAt: string;
};

const buildUptimeEventPayload = (input: {
  eventType: "uptime.down" | "uptime.recovered";
  incidentId: string;
  now: Date;
  monitor: typeof uptimeMonitor.$inferSelect;
  app: typeof app.$inferSelect;
  appBaseUrl: string;
  regions: RegionEvidence[];
}) =>
  ({
    type: input.eventType,
    timestamp: input.now.toISOString(),
    app: { id: input.app.id, name: input.app.name },
    incident: {
      id: input.incidentId,
      url: buildIncidentUrl(input.appBaseUrl, input.app.id, input.incidentId),
    },
    monitor: {
      id: input.monitor.id,
      name: input.monitor.name,
      url: input.monitor.url,
      method: input.monitor.method,
      intervalSeconds: input.monitor.intervalSeconds,
      status: input.eventType === "uptime.down" ? "down" : "up",
      regions: input.regions,
    },
  }) satisfies Record<string, unknown>;

/** Queues one delivery per destination linked to the monitor, in the caller's transaction. */
const insertUptimeDeliveries = async (
  database: DB | Tx,
  input: {
    monitor: typeof uptimeMonitor.$inferSelect;
    incidentId: string;
    eventType: "uptime.down" | "uptime.recovered";
    now: Date;
    appBaseUrl: string;
    regions: RegionEvidence[];
  },
) => {
  const currentApp = await database.query.app.findFirst({
    where: eq(app.id, input.monitor.appId),
  });
  if (!currentApp) return 0;

  const links = await database.query.uptimeMonitorDestination.findMany({
    where: eq(uptimeMonitorDestination.uptimeMonitorId, input.monitor.id),
  });
  if (links.length === 0) return 0;

  const payload = buildUptimeEventPayload({ ...input, app: currentApp });
  await database.insert(notificationDelivery).values(
    links.map((link) => ({
      id: genId("ntdl"),
      appId: currentApp.id,
      destinationId: link.destinationId,
      incidentId: input.incidentId,
      sourceKind: "uptime" as const,
      sourceId: input.monitor.id,
      eventType: input.eventType,
      payload,
      status: "pending" as const,
      nextAttemptAt: input.now,
    })),
  );
  return links.length;
};

const uniqueValues = <T>(values: T[]) => [...new Set(values)];

export {
  buildUptimeEventPayload,
  buildUptimeIncidentSourceKey,
  insertUptimeDeliveries,
  uniqueValues,
};
export type { RegionEvidence };
