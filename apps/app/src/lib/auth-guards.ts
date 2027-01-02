import { getActiveOrganizationId } from "$lib/server/request-context";
import { error, redirect, type RequestEvent } from "@sveltejs/kit";

const requireVerifiedUser = (
  event: RequestEvent,
  { signInRedirectTo = "/sign-in" } = {},
) => {
  const auth = event.locals.auth;
  if (!auth) redirect(302, signInRedirectTo);
  if (!auth.user.emailVerified) {
    redirect(302, `/verify-email?email=${encodeURIComponent(auth.user.email)}`);
  }
  return auth;
};

const requireOrganization = async (
  event: RequestEvent,
  { noOrganizationsRedirectTo = "/organizations/setup" } = {},
) => {
  const auth = requireVerifiedUser(event);
  const organizations =
    await event.locals.container.authService.api.listOrganizations({
      headers: event.request.headers,
    });
  if (organizations.length === 0) redirect(302, noOrganizationsRedirectTo);

  const activeOrganizationId = getActiveOrganizationId(event);
  const activeOrganization = organizations.find(
    (organization) => organization.id === activeOrganizationId,
  );
  if (!activeOrganization) redirect(302, "/organizations");

  return {
    auth,
    organizations,
    activeOrganization,
    activeOrganizationId: activeOrganization.id,
  };
};

/** Also requires a plan. Organizations that are past due keep access to resolve payment. */
const requireBilledOrganization = async (
  event: RequestEvent,
  options?: Parameters<typeof requireOrganization>[1],
) => {
  const context = await requireOrganization(event, options);
  const access =
    await event.locals.container.billingService?.getOrganizationAccessState({
      organizationId: context.activeOrganizationId,
    });
  if (access) {
    if (!access.success) error(500, access.error);
    if (!access.data.hasAccess && access.data.billingStatus !== "past_due") {
      redirect(302, "/organizations/plan");
    }
  }
  return context;
};

const redirectToFirstApp = async (event: RequestEvent) => {
  const { auth, activeOrganizationId } = await requireBilledOrganization(event);
  const apps = await event.locals.container.appService.listApps({
    organizationId: activeOrganizationId,
    userId: auth.user.id,
  });
  if (!apps.success) error(500, apps.error);

  const firstApp = apps.data.apps[0];
  redirect(302, firstApp ? `/a/${firstApp.id}` : "/apps/new");
};

export {
  redirectToFirstApp,
  requireBilledOrganization,
  requireOrganization,
  requireVerifiedUser,
};
