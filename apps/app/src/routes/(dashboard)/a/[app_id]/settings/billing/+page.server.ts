import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

const load = (({ locals }) => {
  if (!locals.container.edition.capabilities.billing) error(404);
}) satisfies PageServerLoad;

export { load };
