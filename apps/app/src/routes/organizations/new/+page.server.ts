import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async (event) => {
  const { organizations } = await event.parent();
  if (organizations.length === 0) throw redirect(302, "/organizations/setup");
}) satisfies PageServerLoad;
