import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

export const load = (async ({ locals, params, parent }) => {
  const parentData = await parent();
  if (!parentData.currentApp) {
    throw error(404, "App not found.");
  }

  const result = await locals.container.ingestionKeyService.listIngestionKeys(
    { includeRevoked: false },
    { appId: params.app_id },
  );

  if (!result.success) {
    throw error(500, "Failed to load ingestion keys.");
  }

  return { keys: result.data.keys };
}) satisfies PageServerLoad;
