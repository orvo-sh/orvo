import type { PageServerLoad } from "./$types";

const load = (async (event) => {
  await event.parent();
  const member = await event.locals.container.authService.api.getActiveMember({
    headers: event.request.headers,
  });
  return { canDeleteApp: ["owner", "admin"].includes(member.role) };
}) satisfies PageServerLoad;

export { load };
