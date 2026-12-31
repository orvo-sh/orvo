import { loadStatusPage, lookupFromHost } from '$lib/server/page';
import type { PageServerLoad } from './$types';

export const load = (async ({ url, platform, setHeaders }) => {
  setHeaders({ 'cache-control': 'public, max-age=30' });
  return loadStatusPage(lookupFromHost(url, platform), platform);
}) satisfies PageServerLoad;
