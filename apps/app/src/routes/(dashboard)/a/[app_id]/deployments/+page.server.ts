import { env } from "$env/dynamic/private";
import { timeFilterPresetEnum, type TimeFilter } from "$lib/core/time-filter";
import { deploymentStatusSchema } from "$lib/server/services/deployments";
import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ depends, locals, params, url }) => {
  depends(`app:deployments:${params.app_id}`);

  const rawPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

  const service = url.searchParams.get("service")?.trim() || undefined;
  const environment = url.searchParams.get("environment")?.trim() || undefined;
  const parsedStatus = deploymentStatusSchema.safeParse(
    url.searchParams.get("status") || undefined,
  );
  const status = parsedStatus.success ? parsedStatus.data : undefined;

  const start = url.searchParams.get("start");
  const end = url.searchParams.get("end");
  const preset = url.searchParams.get("preset");

  let time: TimeFilter | undefined;
  if (
    start &&
    end &&
    !Number.isNaN(Date.parse(start)) &&
    !Number.isNaN(Date.parse(end)) &&
    Date.parse(start) <= Date.parse(end)
  ) {
    time = {
      kind: "range",
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
    };
  } else if (preset) {
    const parsedPreset = timeFilterPresetEnum.safeParse(preset);
    if (parsedPreset.success) {
      time = { kind: "preset", preset: parsedPreset.data };
    }
  }

  const result = await locals.container.deploymentsService.listDeployments(
    {
      page,
      pageSize: 25,
      service,
      environment,
      status,
      time,
    },
    { appId: params.app_id },
  );

  if (!result.success) {
    error(500, result.error);
  }

  return {
    ...result.data,
    filters: {
      service: service ?? "",
      environment: environment ?? "",
      status: status ?? "all",
      time,
    },
    ingestBaseUrl: env.INGEST_BASE_URL ?? "",
  };
}) satisfies PageServerLoad;
