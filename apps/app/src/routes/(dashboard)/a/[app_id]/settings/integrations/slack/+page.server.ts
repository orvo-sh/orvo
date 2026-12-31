import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params, parent, cookies, url }) => {
  const parentData = await parent();
  if (!parentData.currentApp) error(404, "App not found.");

  const result = await locals.container.slackIntegrationService.getIntegration({
    appId: params.app_id,
  });
  if (!result.success) error(500, result.error);

  const completedConnection = cookies.get("orvo_slack_connected") === "1";
  if (completedConnection) {
    cookies.delete("orvo_slack_connected", { path: url.pathname });
  }
  return {
    integration: result.data.integration,
    completedConnection:
      completedConnection && !!result.data.integration?.slackBotUserId,
  };
}) satisfies PageServerLoad;
