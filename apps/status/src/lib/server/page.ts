import { env } from '$env/dynamic/private';
import {
  presentComponents,
  statusFreshness,
  statusHeartbeatSchema,
  statusKeys,
  statusPageSnapshotSchema,
  statusRouteSchema,
  worstComponentStatus,
  type StatusPageSnapshot
} from '@repo/uptime-core';
import { error, redirect } from '@sveltejs/kit';

import { statusLog } from './log';
import { createStore } from './store';

type Lookup =
  | { kind: 'slug'; slug: string }
  | { kind: 'host'; host: string }
  | { kind: 'page'; pageId: string };

const setting = (
  platform: App.Platform | undefined,
  name: 'STATUS_PAGES_DOMAIN' | 'STATUS_HOST_ALIASES' | 'STATUS_HOME_URL'
) => (platform?.env?.[name] ?? env[name] ?? '').trim();

/** Works out which page an address asks for. Throws a redirect for the bare pages domain. */
const lookupFromHost = (url: URL, platform: App.Platform | undefined): Lookup => {
  const host = url.hostname.toLowerCase();
  const aliases = new Map(
    setting(platform, 'STATUS_HOST_ALIASES')
      .split(',')
      .map((pair) => pair.split('=').map((part) => part.trim()))
      .filter((pair): pair is [string, string] => pair.length === 2 && Boolean(pair[0] && pair[1]))
      .map(([aliasHost, pageId]) => [aliasHost.toLowerCase(), pageId])
  );
  const aliased = aliases.get(host);
  if (aliased) return { kind: 'page', pageId: aliased };

  const domain = setting(platform, 'STATUS_PAGES_DOMAIN').toLowerCase();
  if (domain && (host === domain || host === `www.${domain}` || host === `pages.${domain}`)) {
    redirect(302, setting(platform, 'STATUS_HOME_URL') || 'https://orvo.sh');
  }
  if (domain && host.endsWith(`.${domain}`)) {
    const slug = host.slice(0, -domain.length - 1);
    if (!slug.includes('.')) return { kind: 'slug', slug };
  }
  return { kind: 'host', host };
};

type LoadedPage = {
  snapshot: StatusPageSnapshot;
  components: StatusPageSnapshot['components'];
  overall: ReturnType<typeof worstComponentStatus>;
  delayed: boolean;
  delayedSince: string | null;
};

const notFound = () => error(404, 'This status page does not exist.');

/** Loads a page and applies the freshness rule, so missing data never shows as operational. */
const loadStatusPage = async (
  lookup: Lookup,
  platform: App.Platform | undefined
): Promise<LoadedPage> => {
  const store = await createStore(platform);
  if (!store.configured) error(503, 'Status pages are not configured.');

  let pageId: string;
  if (lookup.kind === 'page') {
    pageId = lookup.pageId;
  } else {
    const key =
      lookup.kind === 'slug' ? statusKeys.slug(lookup.slug) : statusKeys.host(lookup.host);
    // Publishing and unpublishing change this small record immediately. Keep the
    // cached copy for outages, but check R2 before serving a cached tombstone.
    const route = await store.read(key, { revalidate: true }).catch(() => null);
    if (!route?.body) notFound();
    const parsed = statusRouteSchema.safeParse(JSON.parse(route!.body!));
    if (!parsed.success || parsed.data.state !== 'active') notFound();
    pageId = (parsed.data as { pageId: string }).pageId;
  }

  const [snapshotDocument, heartbeatDocument] = await Promise.all([
    store.read(statusKeys.snapshot(pageId)).catch(() => null),
    store.read(statusKeys.heartbeat).catch(() => null)
  ]);
  if (!snapshotDocument?.body) notFound();
  const snapshot = statusPageSnapshotSchema.safeParse(JSON.parse(snapshotDocument!.body!));
  if (!snapshot.success) {
    // The app and this Worker disagree about the snapshot format: a deploy-order problem.
    statusLog(platform).error('status: snapshot failed validation', {
      'status_page.id': pageId,
      issue: snapshot.error.issues[0]?.message,
      path: snapshot.error.issues[0]?.path.join('.')
    });
    error(503, 'This status page is temporarily unavailable.');
  }
  const heartbeat = heartbeatDocument?.body
    ? statusHeartbeatSchema.safeParse(JSON.parse(heartbeatDocument.body))
    : null;

  const freshness = statusFreshness({
    heartbeat: heartbeat?.success ? heartbeat.data : null,
    snapshot: snapshot.data,
    now: Date.now()
  });
  const components = presentComponents(snapshot.data, freshness.delayed);
  return {
    snapshot: snapshot.data,
    components,
    overall: worstComponentStatus(components.map((component) => component.status)),
    delayed: freshness.delayed,
    delayedSince: freshness.since
  };
};

export { loadStatusPage, lookupFromHost };
export type { LoadedPage, Lookup };
