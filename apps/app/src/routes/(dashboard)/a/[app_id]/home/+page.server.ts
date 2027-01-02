import { timeFilterPresetEnum } from "$lib/core/time-filter";
import { resolveTimeFilter } from "$lib/server/services/shared/time-filter";
import { ok } from "@repo/utils";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params, parent, url, depends }) => {
  const { currentApp } = await parent();
  if (!currentApp) error(404, "App not found.");

  const hasReceivedFirstSignal =
    !!currentApp.logsFirstReceivedAt ||
    !!currentApp.tracesFirstReceivedAt ||
    !!currentApp.metricsFirstReceivedAt;
  depends(`app:home:${params.app_id}`);
  const preset = timeFilterPresetEnum.safeParse(url.searchParams.get("preset"));
  const time = {
    kind: "preset" as const,
    preset: preset.success ? preset.data : ("last_hour" as const),
  };
  const { startAtUtc, endAtUtc } = resolveTimeFilter(time);
  // One point a minute over the default hour; longer ranges get more points so
  // short spikes aren't averaged away.
  const bucketCount =
    endAtUtc.getTime() - startAtUtc.getTime() > 60 * 60_000 ? 120 : 60;
  const [traceMetrics, incidents, deployments, key, rules, services] =
    await Promise.all([
      locals.container.tracesService.getTraceMetrics(
        { time, bucketCount },
        { appId: params.app_id },
      ),
      locals.container.incidentService.getOpenIncidents(
        {},
        { appId: params.app_id },
      ),
      locals.container.deploymentsService.getDeploymentMarkers(
        { time },
        { appId: params.app_id },
      ),
      hasReceivedFirstSignal
        ? ok(null)
        : locals.container.ingestionKeyService.getIngestionKey(
            {},
            { appId: params.app_id },
          ),
      locals.container.alertRuleService.getAlertRules({ appId: params.app_id }),
      locals.container.tracesService.getTraceServiceSummary(
        { time },
        { appId: params.app_id },
      ),
    ]);
  if (
    !traceMetrics.success ||
    !incidents.success ||
    !deployments.success ||
    !key.success ||
    !rules.success
  )
    error(500, "Failed to load home data.");

  return {
    time,
    traceMetrics: traceMetrics.data,
    incidents: incidents.data.incidents.map((incident) => ({
      ...incident,
      metricName:
        incident.sourceType === "alert"
          ? (rules.data.rules.find((rule) => rule.id === incident.sourceId)
              ?.metricName ?? null)
          : null,
    })),
    deploymentMarkers: deployments.data.markers,
    // Only shapes Scout's suggestions, so Home still loads without it.
    services: services.success
      ? services.data.services.map(
          ({ name, total, errorRate, p95LatencyMs }) => ({
            name,
            total,
            errorRate,
            p95LatencyMs,
          }),
        )
      : [],
    ingestionKey: key.data?.key?.key ?? null,
    hasReceivedFirstSignal,
    loadedAt: new Date(),
  };
}) satisfies PageServerLoad;
