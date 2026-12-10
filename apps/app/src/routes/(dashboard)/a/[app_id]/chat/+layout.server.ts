import { error } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

const load = (({ locals }) => {
  if (!locals.container.edition.capabilities.scout) error(404);
}) satisfies LayoutServerLoad;

export { load };
