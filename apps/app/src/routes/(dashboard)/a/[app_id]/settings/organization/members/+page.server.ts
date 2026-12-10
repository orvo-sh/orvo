import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, parent, request }) => {
  const { currentOrganization } = await parent();
  if (!currentOrganization) {
    throw error(404, "Organization not found.");
  }

  try {
    const [members, invitations] = await Promise.all([
      locals.container.authService.api.listMembers({
        headers: request.headers,
        query: { organizationId: currentOrganization.id },
      }),
      locals.container.authService.api.listInvitations({
        headers: request.headers,
        query: { organizationId: currentOrganization.id },
      }),
    ]);

    return {
      members: members.members,
      invitations: invitations.filter(
        (invitation) =>
          invitation.status === "pending" &&
          new Date(invitation.expiresAt).getTime() > Date.now(),
      ),
    };
  } catch {
    throw error(500, "Failed to load members and invitations.");
  }
}) satisfies PageServerLoad;
