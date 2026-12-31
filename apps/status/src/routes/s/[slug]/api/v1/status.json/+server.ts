import { loadStatusPage } from '$lib/server/page';
import { statusJson } from '$lib/server/outputs';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, platform }) => {
  const page = await loadStatusPage({ kind: 'slug', slug: params.slug.toLowerCase() }, platform);
  return statusJson(page);
};
