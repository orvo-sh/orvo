import { loadStatusPage } from '$lib/server/page';
import { atomFeed } from '$lib/server/outputs';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, params, platform }) => {
  const page = await loadStatusPage({ kind: 'slug', slug: params.slug.toLowerCase() }, platform);
  return atomFeed(page, url);
};
