import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params, parent }) => {
  const parentData = await parent();
  if (!parentData.currentApp) {
    error(404, "App not found.");
  }

  const [destinationsResult, defaultRecipientsResult, slackIntegrationResult] =
    await Promise.all([
      locals.container.notificationDestinationService.listNotificationDestinations(
        {
          appId: params.app_id,
        },
      ),
      locals.container.notificationDestinationService.getDefaultEmailRecipients(
        {
          organizationId: parentData.activeOrganizationId,
        },
      ),
      locals.container.slackIntegrationService.getIntegration({
        appId: params.app_id,
      }),
    ]);

  if (!destinationsResult.success) error(500, destinationsResult.error);

  return {
    destinations: destinationsResult.data.destinations,
    defaultRecipientsResult,
    slackIntegrationResult,
  };
}) satisfies PageServerLoad;
