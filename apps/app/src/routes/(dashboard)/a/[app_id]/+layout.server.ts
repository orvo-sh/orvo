import { getActiveOrganizationId } from "$lib/server/request-context";
import { error, redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

export const load = (async (event) => {
  event.depends("app:scout-usage");
  const auth = event.locals.auth;

  if (!auth) {
    throw redirect(302, "/sign-in");
  }

  if (!auth.user.emailVerified) {
    throw redirect(
      302,
      `/verify-email?email=${encodeURIComponent(auth.user.email)}`,
    );
  }

  const organizations =
    await event.locals.container.authService.api.listOrganizations({
      headers: event.request.headers,
    });

  if (organizations.length === 0) {
    throw redirect(302, "/organizations/new");
  }

  const activeOrganizationId = getActiveOrganizationId(event);
  if (
    !activeOrganizationId ||
    !organizations.some(
      (organization) => organization.id === activeOrganizationId,
    )
  ) {
    throw redirect(302, "/organizations");
  }

  const currentOrganization =
    organizations.find(
      (organization) => organization.id === activeOrganizationId,
    ) ?? null;
  if (!currentOrganization) {
    throw redirect(302, "/organizations");
  }

  const appsResult = await event.locals.container.appService.listApps({
    organizationId: activeOrganizationId,
    userId: auth.user.id,
  });

  if (!appsResult.success) {
    throw redirect(302, "/apps/new");
  }

  const apps = appsResult.data.apps;
  if (apps.length === 0) {
    throw redirect(302, "/apps/new");
  }

  const currentApp = apps.find((app) => app.id === event.params.app_id) ?? null;
  if (!currentApp) {
    throw redirect(302, `/a/${apps[0].id}`);
  }

  const [dashboardsResult, accessResult] = await Promise.all([
    event.locals.container.dashboardService.getDashboards({
      appId: currentApp.id,
      userId: auth.user.id,
    }),
    event.locals.container.billingService?.getOrganizationAccessState({
      organizationId: activeOrganizationId,
    }),
  ]);
  if (!dashboardsResult.success) error(500, dashboardsResult.error);

  if (
    accessResult &&
    (!accessResult.success ||
      (!accessResult.data.hasAccess &&
        !accessResult.data.trialExpired &&
        ![
          "past_due",
          "unpaid",
          "incomplete",
          "incomplete_expired",
          "canceled",
          "paused",
        ].includes(accessResult.data.billingStatus ?? "")))
  ) {
    throw redirect(302, "/organizations/plan");
  }

  const billingStateResult =
    await event.locals.container.billingService?.getBillingState({
      organizationId: activeOrganizationId,
      userId: auth.user.id,
    });

  return {
    user: auth.user,
    organizations,
    activeOrganizationId,
    currentOrganization,
    apps,
    currentApp,
    dashboards: dashboardsResult.data.dashboards,
    billingSummary:
      billingStateResult && billingStateResult.success
        ? {
            billingPlan: billingStateResult.data.billingPlan,
            billingStatus: billingStateResult.data.billingStatus,
            billingActionLabel: billingStateResult.data.billingActionLabel,
            canManageBilling: billingStateResult.data.canManageBilling,
            trialEnded: billingStateResult.data.trialEnded,
            hasPaymentMethod: billingStateResult.data.hasPaymentMethod,
            trialStart: billingStateResult.data.trialStart,
            trialEnd: billingStateResult.data.trialEnd,
            paymentGraceEnd: billingStateResult.data.paymentGraceEnd,
            includedBytes: billingStateResult.data.ingestLimitBytes,
            usedBytes:
              billingStateResult.data.logsIngestedBytes +
              billingStateResult.data.metricsIngestedBytes +
              billingStateResult.data.tracesIngestedBytes,
            logsIngestedBytes: billingStateResult.data.logsIngestedBytes,
            metricsIngestedBytes: billingStateResult.data.metricsIngestedBytes,
            tracesIngestedBytes: billingStateResult.data.tracesIngestedBytes,
            chatUsage: billingStateResult.data.chatUsage,
            usagePercent:
              billingStateResult.data.ingestLimitBytes > 0
                ? Math.min(
                    100,
                    Math.round(
                      ((billingStateResult.data.logsIngestedBytes +
                        billingStateResult.data.metricsIngestedBytes +
                        billingStateResult.data.tracesIngestedBytes) /
                        billingStateResult.data.ingestLimitBytes) *
                        100,
                    ),
                  )
                : 0,
          }
        : null,
  };
}) satisfies LayoutServerLoad;
