import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params, parent }) => {
  const parentData = await parent();
  const appId = parentData.currentApp?.id ?? params.app_id;

  const result = await locals.container.alertRuleService.getAlertRules({
    appId,
  });

  if (!result.success) error(500, result.error);

  return { rules: result.data.rules };
}) satisfies PageServerLoad;
