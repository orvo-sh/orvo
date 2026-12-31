import { loadStatusPage, lookupFromHost } from '$lib/server/page';
import { badge } from '$lib/server/outputs';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, platform }) => {
  const page = await loadStatusPage(lookupFromHost(url, platform), platform);
  return badge(page);
};
