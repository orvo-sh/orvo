import { requireOrganization } from "$lib/auth-guards";
import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async (event) => {
  const g = await requireOrganization(event);

  if (event.locals.container.billingService) {
    const billingState =
      await event.locals.container.billingService.getBillingState({
        organizationId: g.activeOrganizationId,
      });

    if (!billingState.success || !billingState.data.billingPlan) {
      throw redirect(302, "/organizations/plan");
    }
  }

  const appsResult = await event.locals.container.appService.listApps({
    organizationId: g.activeOrganizationId,
    userId: g.auth.user.id,
  });
  if (!appsResult.success) error(500, appsResult.error);

  return {
    user: g.auth.user,
    apps: appsResult.data.apps,
    hasApps: appsResult.data.apps.length > 0,
    trialStarted: event.url.searchParams.get("trial") === "started",
  };
}) satisfies PageServerLoad;
