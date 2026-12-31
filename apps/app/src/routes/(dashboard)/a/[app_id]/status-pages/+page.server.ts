import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params }) => {
  const result = await locals.container.statusPageService.listStatusPages({
    appId: params.app_id,
  });
  if (!result.success) error(500, result.error);
  return result.data;
}) satisfies PageServerLoad;
