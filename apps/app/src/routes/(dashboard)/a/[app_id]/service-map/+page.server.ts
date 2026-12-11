import { error } from "@sveltejs/kit";
import { timeFilterSchema } from "$lib/core/time-filter";
import type { PageServerLoad } from "./$types";

export const load = (async ({ parent, locals, params, url, depends }) => {
  await parent();
  depends(`app:service-map:${params.app_id}`);
  const start = url.searchParams.get("start");
  const end = url.searchParams.get("end");
  const parsed = timeFilterSchema.safeParse(
    start && end
      ? { kind: "range", start, end }
      : {
          kind: "preset",
          preset:
            url.searchParams.get("preset") ??
            url.searchParams.get("t") ??
            "last_hour",
        },
  );
  const time = parsed.success
    ? parsed.data
    : { kind: "preset" as const, preset: "last_hour" as const };
  const result = await locals.container.tracesService.getServiceGraph(
    { time },
    { appId: params.app_id },
  );
  if (!result.success) error(500, result.error);
  return { graph: result.data, time };
}) satisfies PageServerLoad;
