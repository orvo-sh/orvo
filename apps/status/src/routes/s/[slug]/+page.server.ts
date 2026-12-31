import { loadStatusPage } from '$lib/server/page';
import type { PageServerLoad } from './$types';

/** Path-based addresses, for deployments without a pages domain. */
export const load = (async ({ params, platform, setHeaders }) => {
  setHeaders({ 'cache-control': 'public, max-age=30' });
  return loadStatusPage({ kind: 'slug', slug: params.slug.toLowerCase() }, platform);
}) satisfies PageServerLoad;
