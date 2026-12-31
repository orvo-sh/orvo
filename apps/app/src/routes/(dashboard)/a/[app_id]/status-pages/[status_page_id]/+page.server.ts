import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params }) => {
  const result = await locals.container.statusPageService.getStatusPage(
    params.status_page_id,
    {
      appId: params.app_id,
    },
  );
  if (!result.success) {
    error(result.error === "Status page not found." ? 404 : 500, result.error);
  }
  return result.data;
}) satisfies PageServerLoad;
