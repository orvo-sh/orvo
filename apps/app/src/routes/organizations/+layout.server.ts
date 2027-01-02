import { requireVerifiedUser } from "$lib/auth-guards";
import { getActiveOrganizationId } from "$lib/server/request-context";
import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

export const load = (async (event) => {
  const auth = requireVerifiedUser(event);

  const organizations =
    await event.locals.container.authService.api.listOrganizations({
      headers: event.request.headers,
    });

  if (
    organizations.length === 0 &&
    !["/organizations/new", "/organizations/setup"].includes(event.url.pathname)
  ) {
    throw redirect(302, "/organizations/setup");
  }

  const activeOrganizationId = getActiveOrganizationId(event);
  if (
    event.url.pathname === "/organizations/plan" &&
    (!activeOrganizationId ||
      !organizations.some(
        (organization) => organization.id === activeOrganizationId,
      ))
  ) {
    throw redirect(302, "/organizations");
  }

  return {
    organizations,
    user: auth.user,
    activeOrganizationId: activeOrganizationId ?? undefined,
  };
}) satisfies LayoutServerLoad;
