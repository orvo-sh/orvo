import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import {
  agentInstallation,
  alertRule,
  chat,
  deployment,
  heartbeatMonitor,
  incident,
  statusPage,
  uptimeMonitor,
} from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { searchAppInputSchema } from "../schema";
import type { MetricsService } from "../../metrics";

const createSearchApp =
  ({
    db,
    logger,
    getMetricOptions,
  }: {
    db: DB;
    logger: Logger;
    getMetricOptions: MetricsService["getAlertMetricOptions"];
  }) =>
  async (
    input: z.input<typeof searchAppInputSchema>,
    context: { appId: string; organizationId: string; userId: string },
  ) => {
    const parsed = searchAppInputSchema.safeParse(input);
    if (!parsed.success) return err("Enter a search term.");

    const { appId, organizationId, userId } = context;
    const { term } = parsed.data;
    const matches = (column: AnyPgColumn) =>
      sql`strpos(lower(${column}), lower(${term})) > 0`;
    const exactFirst = (column: AnyPgColumn) =>
      sql`case when lower(${column}) = lower(${term}) then 0 when strpos(lower(${column}), lower(${term})) = 1 then 1 else 2 end`;
    const limit = 8;

    try {
      const [
        hosts,
        alerts,
        heartbeats,
        uptimeMonitors,
        statusPages,
        deployments,
        incidents,
        chats,
        metrics,
      ] = await Promise.all([
        db.query.agentInstallation.findMany({
          columns: { id: true, displayName: true, hostName: true },
          where: and(
            eq(agentInstallation.appId, appId),
            isNull(agentInstallation.revokedAt),
            or(
              matches(agentInstallation.displayName),
              matches(agentInstallation.hostName),
              matches(agentInstallation.hostId),
            ),
          ),
          orderBy: [
            sql`least(${exactFirst(agentInstallation.displayName)}, ${exactFirst(agentInstallation.hostName)}, ${exactFirst(agentInstallation.hostId)})`,
            asc(agentInstallation.hostName),
          ],
          limit,
        }),
        db.query.alertRule.findMany({
          columns: { id: true, name: true },
          where: and(
            eq(alertRule.appId, appId),
            eq(alertRule.isDraft, false),
            matches(alertRule.name),
          ),
          orderBy: [exactFirst(alertRule.name), asc(alertRule.name)],
          limit,
        }),
        db.query.heartbeatMonitor.findMany({
          columns: { id: true, name: true },
          where: and(
            eq(heartbeatMonitor.appId, appId),
            matches(heartbeatMonitor.name),
          ),
          orderBy: [
            exactFirst(heartbeatMonitor.name),
            asc(heartbeatMonitor.name),
          ],
          limit,
        }),
        db.query.uptimeMonitor.findMany({
          columns: { id: true, name: true, url: true },
          where: and(
            eq(uptimeMonitor.appId, appId),
            or(matches(uptimeMonitor.name), matches(uptimeMonitor.url)),
          ),
          orderBy: [exactFirst(uptimeMonitor.name), asc(uptimeMonitor.name)],
          limit,
        }),
        db.query.statusPage.findMany({
          columns: { id: true, title: true, slug: true },
          where: and(
            eq(statusPage.appId, appId),
            or(matches(statusPage.title), matches(statusPage.slug)),
          ),
          orderBy: [exactFirst(statusPage.title), asc(statusPage.title)],
          limit,
        }),
        db.query.deployment.findMany({
          columns: {
            id: true,
            version: true,
            service: true,
            environment: true,
          },
          where: and(
            eq(deployment.appId, appId),
            or(
              matches(deployment.version),
              matches(deployment.service),
              matches(deployment.commitSha),
              matches(deployment.author),
              matches(deployment.commitMessage),
            ),
          ),
          orderBy: [
            exactFirst(deployment.version),
            desc(deployment.deployedAt),
          ],
          limit,
        }),
        db.query.incident.findMany({
          columns: { id: true, title: true },
          where: and(eq(incident.appId, appId), matches(incident.title)),
          orderBy: [exactFirst(incident.title), desc(incident.openedAt)],
          limit,
        }),
        db.query.chat.findMany({
          columns: { id: true, title: true },
          where: and(
            eq(chat.appId, appId),
            eq(chat.organizationId, organizationId),
            eq(chat.createdBy, userId),
            matches(chat.title),
          ),
          orderBy: [exactFirst(chat.title), desc(chat.updatedAt)],
          limit,
        }),
        getMetricOptions({ kind: "metrics", query: term, limit }, context),
      ]);

      return ok({
        groups: [
          {
            route: "hosts",
            label: "Hosts",
            items: hosts.map(({ id, displayName, hostName }) => ({
              id,
              name: displayName || hostName,
              detail:
                displayName && displayName !== hostName ? hostName : undefined,
            })),
          },
          { route: "alerts", label: "Alert rules", items: alerts },
          { route: "heartbeats", label: "Heartbeats", items: heartbeats },
          {
            route: "uptime",
            label: "Uptime",
            items: uptimeMonitors.map(({ id, name, url }) => ({
              id,
              name,
              detail: url,
            })),
          },
          {
            route: "status-pages",
            label: "Status pages",
            items: statusPages.map(({ id, title, slug }) => ({
              id,
              name: title,
              detail: slug,
            })),
          },
          {
            route: "deployments",
            label: "Deployments",
            items: deployments.map(({ id, version, service, environment }) => ({
              id,
              name: version,
              detail: `${service} · ${environment}`,
            })),
          },
          {
            route: "incidents",
            label: "Incidents",
            items: incidents.map(({ id, title }) => ({ id, name: title })),
          },
          {
            route: "chat",
            label: "Scout chats",
            items: chats.map(({ id, title }) => ({ id, name: title })),
          },
          {
            route: "metrics",
            label: "Metrics",
            items: metrics.success
              ? metrics.data.values.map(({ value }) => ({
                  id: value,
                  name: value,
                }))
              : [],
          },
        ],
      });
    } catch (error) {
      // Drizzle includes the SQL parameters (including the raw search) in its message.
      const cause =
        error instanceof Error && error.cause instanceof Error
          ? error.cause
          : undefined;
      const failure = new Error(
        `App search query failed (${cause?.name ?? "unknown"}; app ${appId})`,
      );
      recordError(failure);
      logger.error("searchApp: failed to search app records", failure);
      return err("Could not search app records.");
    }
  };

export { createSearchApp };
