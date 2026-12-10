import { requireVerifiedUser } from "$lib/auth-guards";
import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async (event) => {
  const { user } = requireVerifiedUser(event);
  const { onboardingService, authService, billingService } =
    event.locals.container;
  const result = await onboardingService.ensureFirstOrganization({
    userId: user.id,
  });
  if (!result.success) error(500, result.error);
  const organizationId = result.data.id;
  if (!organizationId) throw redirect(302, "/organizations");

  await authService.api.setActiveOrganization({
    headers: event.request.headers,
    body: { organizationId },
  });

  if (billingService) {
    const billingState = await billingService.getBillingState({
      organizationId,
    });
    if (!billingState.success) error(500, billingState.error);
    if (
      billingState.data.billingPlan ||
      billingState.data.trialStart !== null
    ) {
      throw redirect(302, "/");
    }

    const trial = await billingService.startFreeTrial(
      { plan: "pro" },
      { organizationId, userId: user.id },
    );
    if (!trial.success) {
      // A concurrent setup request may have started the trial while we waited.
      const access = await billingService.getOrganizationAccessState({
        organizationId,
      });
      if (!access.success || !access.data.hasAccess) error(503, trial.error);
    }
  }

  throw redirect(302, billingService ? "/apps/new?trial=started" : "/apps/new");
}) satisfies PageServerLoad;
