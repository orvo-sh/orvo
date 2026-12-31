import { loadStatusPage, lookupFromHost } from '$lib/server/page';
import { atomFeed } from '$lib/server/outputs';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, platform }) => {
  const page = await loadStatusPage(lookupFromHost(url, platform), platform);
  return atomFeed(page, url);
};
