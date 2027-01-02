import { z } from 'zod';

/**
 * Public status pages. The app writes these documents to a private bucket and the status
 * Worker reads them, so both sides share this file. Nothing here may carry a target URL,
 * a response detail or an internal id: everything in a snapshot is shown to the public.
 */

const componentStatuses = [
  'operational',
  'degraded',
  'partial_outage',
  'major_outage',
  'maintenance',
  'unknown'
] as const;
type ComponentStatus = (typeof componentStatuses)[number];

const incidentPostStatuses = ['investigating', 'identified', 'monitoring', 'resolved'] as const;
const maintenancePostStatuses = ['scheduled', 'in_progress', 'completed'] as const;
const postStatuses = [...incidentPostStatuses, ...maintenancePostStatuses] as const;
const postImpacts = ['none', 'minor', 'major', 'critical', 'maintenance'] as const;

/** Slugs are DNS labels under the pages domain (acme.orvo.page). */
const statusPageSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u, 'Use lowercase letters, numbers and dashes.');

/** Names that must never become a page subdomain. */
const reservedStatusPageSlugs = new Set([
  'www',
  'api',
  'app',
  'admin',
  'pages',
  'status',
  'mail',
  'smtp',
  'docs',
  'help',
  'support',
  'blog',
  'cdn',
  'static',
  'assets',
  'orvo',
  'login',
  'auth',
  'billing',
  'security'
]);

const isoDateTime = z.iso.datetime({ offset: true });

const snapshotDaySchema = z.object({
  /** YYYY-MM-DD in UTC. */
  date: z.iso.date(),
  /** Share of passing checks, 0–100 with two decimals; null when nothing was measured. */
  uptime: z.number().min(0).max(100).nullable(),
  /** The worst manual or post status recorded that day, if any. */
  status: z.enum(componentStatuses).nullable()
});

const snapshotComponentSchema = z.object({
  /** A random public key; stable for the component's life, never a database id. */
  key: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable(),
  group: z.string().max(120).nullable(),
  status: z.enum(componentStatuses),
  /** Whether a monitor drives this component (and so whether freshness applies to it). */
  monitored: z.boolean(),
  uptime: z.number().min(0).max(100).nullable(),
  days: z.array(snapshotDaySchema).max(90)
});

const snapshotPostUpdateSchema = z.object({
  status: z.enum(postStatuses),
  body: z.string().max(10_000),
  at: isoDateTime
});

const snapshotPostSchema = z.object({
  key: z.string().min(1).max(64),
  kind: z.enum(['incident', 'maintenance']),
  title: z.string().min(1).max(200),
  status: z.enum(postStatuses),
  impact: z.enum(postImpacts),
  components: z.array(z.string()).max(100),
  startsAt: isoDateTime.nullable(),
  endsAt: isoDateTime.nullable(),
  createdAt: isoDateTime,
  resolvedAt: isoDateTime.nullable(),
  updates: z.array(snapshotPostUpdateSchema).max(50)
});

const statusPageSnapshotSchema = z.object({
  version: z.literal(1),
  generatedAt: isoDateTime,
  page: z.object({
    title: z.string().min(1).max(120),
    description: z.string().max(500).nullable(),
    logoUrl: z.url({ protocol: /^https$/u }).nullable(),
    websiteUrl: z.url({ protocol: /^https?$/u }).nullable(),
    theme: z.enum(['auto', 'light', 'dark']),
    accentColor: z
      .string()
      .regex(/^#[0-9a-f]{6}$/iu)
      .nullable(),
    historyDays: z.number().int().min(7).max(90)
  }),
  components: z.array(snapshotComponentSchema).max(100),
  /** Unresolved posts, then posts resolved in the last 14 days, newest first. */
  posts: z.array(snapshotPostSchema).max(50)
});

/** Written by the publisher on every run, after the pages it published. */
const statusHeartbeatSchema = z.object({
  /** When the publisher last finished a run. */
  at: isoDateTime,
  /** The newest probe result Orvo had stored at that time; null before the first check. */
  probesSeenAt: isoDateTime.nullable()
});

/** Which page an address serves, or a tombstone saying it serves none and caches must not answer. */
const statusRouteSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('active'), pageId: z.string().min(1) }),
  z.object({ state: z.literal('removed'), at: isoDateTime })
]);

type StatusPageSnapshot = z.infer<typeof statusPageSnapshotSchema>;
type StatusHeartbeat = z.infer<typeof statusHeartbeatSchema>;
type StatusRoute = z.infer<typeof statusRouteSchema>;

const statusKeys = {
  snapshot: (pageId: string) => `pages/${pageId}/snapshot.json`,
  heartbeat: 'heartbeat.json',
  slug: (slug: string) => `slugs/${slug.toLowerCase()}.json`,
  host: (hostname: string) => `hosts/${hostname.toLowerCase()}.json`
} as const;

/** The publisher runs every minute; five missed runs means Orvo has stopped publishing. */
const PUBLISHER_STALE_AFTER_MS = 5 * 60_000;
/** Probers report at least every minute while any monitor exists. */
const PROBES_STALE_AFTER_MS = 5 * 60_000;

/**
 * Whether the page must say its data is delayed. Monitored components then show `unknown`,
 * so a page never presents missing data as operational.
 */
const statusFreshness = (input: {
  heartbeat: StatusHeartbeat | null;
  snapshot: Pick<StatusPageSnapshot, 'generatedAt' | 'components'>;
  now: number;
}): { delayed: boolean; since: string | null } => {
  const hasMonitored = input.snapshot.components.some((component) => component.monitored);
  const publishedAt = Math.max(
    Date.parse(input.snapshot.generatedAt),
    input.heartbeat ? Date.parse(input.heartbeat.at) : 0
  );
  if (input.now - publishedAt > PUBLISHER_STALE_AFTER_MS) {
    return { delayed: true, since: new Date(publishedAt).toISOString() };
  }
  if (hasMonitored) {
    const probesAt = input.heartbeat?.probesSeenAt
      ? Date.parse(input.heartbeat.probesSeenAt)
      : null;
    // No heartbeat yet means we can't vouch for probes either; trust the fresh snapshot alone.
    if (input.heartbeat && (probesAt === null || input.now - probesAt > PROBES_STALE_AFTER_MS)) {
      return { delayed: true, since: probesAt === null ? null : new Date(probesAt).toISOString() };
    }
  }
  return { delayed: false, since: null };
};

const statusSeverity: Record<ComponentStatus, number> = {
  operational: 0,
  unknown: 1,
  maintenance: 2,
  degraded: 3,
  partial_outage: 4,
  major_outage: 5
};

const worstComponentStatus = (statuses: ComponentStatus[]): ComponentStatus =>
  statuses.reduce<ComponentStatus>(
    (worst, status) => (statusSeverity[status] > statusSeverity[worst] ? status : worst),
    'operational'
  );

/** Applies freshness to a snapshot's components, as the status page and its API show them. */
const presentComponents = (
  snapshot: Pick<StatusPageSnapshot, 'components'>,
  delayed: boolean
): StatusPageSnapshot['components'] =>
  snapshot.components.map((component) =>
    delayed && component.monitored && component.status !== 'maintenance'
      ? { ...component, status: 'unknown' }
      : component
  );

export {
  componentStatuses,
  incidentPostStatuses,
  maintenancePostStatuses,
  postImpacts,
  postStatuses,
  presentComponents,
  PROBES_STALE_AFTER_MS,
  PUBLISHER_STALE_AFTER_MS,
  reservedStatusPageSlugs,
  statusFreshness,
  statusHeartbeatSchema,
  statusKeys,
  statusPageSlugSchema,
  statusPageSnapshotSchema,
  statusRouteSchema,
  statusSeverity,
  worstComponentStatus
};
export type { ComponentStatus, StatusHeartbeat, StatusPageSnapshot, StatusRoute };
