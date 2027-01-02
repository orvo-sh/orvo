import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

const load = (async (event) => {
  await event.parent();
  const { authService, deployment } = event.locals.container;
  if (!deployment.selfHosted) error(404);
  const member = await authService.api.getActiveMember({
    headers: event.request.headers,
  });
  return { canManageFeatures: member.role === "owner" };
}) satisfies PageServerLoad;

export { load };
