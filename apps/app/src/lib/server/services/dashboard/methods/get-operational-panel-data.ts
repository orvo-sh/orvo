import type { DB } from "@repo/db";
import { heartbeatMonitor, incident } from "@repo/db/schema";
import type { DashboardPanel } from "$lib/dashboards/schema";
import { and, count, eq, gte, lte, sql } from "drizzle-orm";

const createGetOperationalPanelData =
  ({ db }: { db: DB }) =>
  async (
    panel: DashboardPanel,
    context: { appId: string; startAtUtc: Date; endAtUtc: Date },
  ) => {
    if (panel.source === "heartbeats") {
      // Monitor status is a current snapshot, never a historical uptime percentage.
      const status = sql<string>`case when ${heartbeatMonitor.pausedAt} is not null then 'paused' else ${heartbeatMonitor.status}::text end`;
      const rows = await db
        .select({ name: status, value: count() })
        .from(heartbeatMonitor)
        .where(
          and(
            eq(heartbeatMonitor.appId, context.appId),
            panel.status ? sql`${status} = ${panel.status}` : undefined,
          ),
        )
        .groupBy(status);
      return {
        series:
          panel.groupBy === "status"
            ? rows.map((row) => ({
                ...row,
                name:
                  row.name === "never_received"
                    ? "Waiting for first check-in"
                    : row.name === "grace"
                      ? "Running late"
                      : row.name.charAt(0).toUpperCase() + row.name.slice(1),
                buckets: [] as { time: string; value: number | null }[],
              }))
            : [
                {
                  name: "All",
                  value: rows.reduce((sum, row) => sum + row.value, 0),
                  buckets: [] as { time: string; value: number | null }[],
                },
              ],
      };
    }
    const rows = await db
      .select({ status: incident.status, openedAt: incident.openedAt })
      .from(incident)
      .where(
        and(
          eq(incident.appId, context.appId),
          gte(incident.openedAt, context.startAtUtc),
          lte(incident.openedAt, context.endAtUtc),
          panel.status
            ? sql`${incident.status}::text = ${panel.status}`
            : undefined,
        ),
      );
    const bucketMs = Math.max(
      1,
      Math.ceil(
        (context.endAtUtc.getTime() - context.startAtUtc.getTime()) / 60,
      ),
    );
    return {
      series: (panel.groupBy === "status"
        ? [...new Set(rows.map((row) => row.status))]
        : ["All"]
      ).map((name) => {
        const matches = rows.filter(
          (row) => name === "All" || row.status === name,
        );
        const counts = Array.from({ length: 60 }, () => 0);
        for (const row of matches)
          counts[
            Math.min(
              59,
              Math.floor(
                (row.openedAt.getTime() - context.startAtUtc.getTime()) /
                  bucketMs,
              ),
            )
          ]++;
        return {
          name: name.charAt(0).toUpperCase() + name.slice(1),
          value: matches.length,
          buckets: counts.map((value, index) => ({
            time: new Date(
              context.startAtUtc.getTime() + index * bucketMs,
            ).toISOString(),
            value,
          })),
        };
      }),
    };
  };

export { createGetOperationalPanelData };
