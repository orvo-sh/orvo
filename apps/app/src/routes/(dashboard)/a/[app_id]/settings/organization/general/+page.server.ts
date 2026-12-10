import type { PageServerLoad } from "./$types";

const load = (async (event) => {
  await event.parent();
  const member = await event.locals.container.authService.api.getActiveMember({
    headers: event.request.headers,
  });
  return { canDeleteOrganization: member.role === "owner" };
}) satisfies PageServerLoad;

export { load };
