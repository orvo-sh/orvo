import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ depends, locals, params, parent }) => {
  depends(`app:host-inventory:${params.app_id}`);
  await parent();

  const result = await locals.container.agentService.getHosts({
    appId: params.app_id,
  });

  if (!result.success) {
    error(500, result.error);
  }

  const { hosts } = result.data;
  const telemetry = hosts.length
    ? await locals.container.agentService.getHostTelemetry({
        appId: params.app_id,
      })
    : null;

  return {
    appId: params.app_id,
    hosts,
    telemetry: telemetry?.success
      ? { data: telemetry.data, checkedAt: Date.now() }
      : null,
  };
}) satisfies PageServerLoad;
