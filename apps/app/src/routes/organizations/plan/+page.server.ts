import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async (event) => {
  const organizationId = event.locals.auth?.session.activeOrganizationId;
  if (!organizationId) throw redirect(302, "/");
  if (!event.locals.container.billingService) throw redirect(302, "/");

  const billingState =
    await event.locals.container.billingService.getBillingState({
      organizationId,
    });

  if (!billingState.success) error(500, billingState.error);

  const accessState =
    await event.locals.container.billingService.getOrganizationAccessState({
      organizationId,
    });

  if (!accessState.success) error(500, accessState.error);

  if (
    billingState.data.billingPlan ||
    accessState.data.hasAccess ||
    accessState.data.billingStatus === "past_due"
  ) {
    const appsResult = await event.locals.container.appService.listApps({
      organizationId,
      userId: event.locals.auth!.user.id,
    });

    if (!appsResult.success) error(500, appsResult.error);
    if (appsResult.data.apps.length === 0) {
      throw redirect(302, "/apps/new");
    }

    const firstApp = appsResult.data.apps[0];
    throw redirect(302, `/a/${firstApp.id}/settings/billing`);
  }

  return {
    organizationId,
    canStartTrial: billingState.data.trialStart === null,
  };
}) satisfies PageServerLoad;
