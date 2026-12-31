import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params, parent }) => {
  const { currentApp } = await parent();
  if (!currentApp) {
    error(404, "App not found.");
  }

  const context = { appId: params.app_id };
  const source = {
    sourceType: "uptime" as const,
    sourceId: params.uptime_monitor_id,
  };
  const [
    monitorResult,
    historyResult,
    destinationsResult,
    incidentsResult,
    incidentEventsResult,
  ] = await Promise.all([
    locals.container.uptimeService.getUptimeMonitor(
      params.uptime_monitor_id,
      context,
    ),
    locals.container.uptimeService.getUptimeHistory(
      params.uptime_monitor_id,
      context,
    ),
    locals.container.notificationDestinationService.listNotificationDestinations(
      context,
    ),
    locals.container.incidentService.getOpenIncidents(
      { ...source, limit: 20 },
      context,
    ),
    locals.container.incidentService.listSourceEvents(
      { ...source, limit: 40 },
      context,
    ),
  ]);

  if (!monitorResult.success) {
    error(
      monitorResult.error === "Uptime monitor not found." ? 404 : 500,
      monitorResult.error,
    );
  }
  if (
    !historyResult.success ||
    !destinationsResult.success ||
    !incidentsResult.success ||
    !incidentEventsResult.success
  ) {
    error(500, "Failed to load uptime monitor.");
  }

  return {
    monitor: monitorResult.data.monitor,
    history: historyResult.data.history,
    destinations: destinationsResult.data.destinations,
    incidents: incidentsResult.data.incidents,
    incidentEvents: incidentEventsResult.data.events,
  };
}) satisfies PageServerLoad;
