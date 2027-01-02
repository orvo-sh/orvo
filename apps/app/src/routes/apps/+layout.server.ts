import { requireBilledOrganization } from "$lib/auth-guards";
import type { LayoutServerLoad } from "./$types";

export const load = (async (event) => {
  const { activeOrganizationId, organizations } =
    await requireBilledOrganization(event, {
      noOrganizationsRedirectTo: "/organizations/new",
    });
  return { activeOrganizationId, organizations };
}) satisfies LayoutServerLoad;
