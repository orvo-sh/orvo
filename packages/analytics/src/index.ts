import type {
  BeforeSendFn,
  CaptureResult,
  PostHog,
  PostHogConfig
} from 'posthog-js/dist/module.no-external.js';

type AnalyticsConfig = {
  // Supplied by the deployment; Orvo ships no default project.
  projectToken: string;
  host: string;
};
type AnalyticsData = Record<string, string | number | boolean>;
type Properties = Record<string, unknown>;

const pagePaths = {
  home: '/',
  pricing: '/pricing',
  docs: '/docs',
  docsConcepts: '/docs/concepts',
  docsGettingStarted: '/docs/getting-started',
  docsGuides: '/docs/guides',
  docsIntegrations: '/docs/integrations',
  docsOpenTelemetry: '/docs/opentelemetry',
  docsProduct: '/docs/product',
  docsReference: '/docs/reference',
  signup: '/signup',
  onboarding: '/onboarding',
  app: '/app',
  billing: '/billing'
} as const;

type AnalyticsPage = keyof typeof pagePaths;
const campaignValues = {
  utm_source: [
    'github',
    'hacker_news',
    'hn',
    'linkedin',
    'newsletter',
    'peerlist',
    'product_hunt',
    'reddit',
    'x'
  ],
  utm_medium: ['community', 'email', 'organic', 'referral', 'social'],
  utm_campaign: ['launch', 'orvo_launch']
} as const;
type Campaign = Partial<{ [Key in keyof typeof campaignValues]: string }>;

const publicCampaign = (campaign?: Campaign) => {
  const values: Record<string, string> = {};
  for (const key of Object.keys(campaignValues) as (keyof Campaign)[]) {
    const value = campaign?.[key]?.toLowerCase();
    if (value && (campaignValues[key] as readonly string[]).includes(value)) values[key] = value;
  }
  return values;
};

// Only these SDK-computed properties leave the browser. Cookieless ingestion needs the
// token, sentinel distinct ID, user agent, host, and timezone; the rest is coarse
// client context. Everything else (live URL, referrer, title, screen, session, and
// person data) is dropped, and page, campaign, and event properties are set by Orvo.
const sdkProperties = new Set([
  'token',
  'distinct_id',
  '$cookieless_mode',
  '$process_person_profile',
  '$lib',
  '$lib_version',
  '$insert_id',
  '$time',
  '$timezone',
  '$raw_user_agent',
  '$browser',
  '$browser_version',
  '$os',
  '$device_type'
]);

// No automatic capture, replay, remote configuration, external scripts, person
// profiles, or browser storage.
const clientConfig = {
  cookieless_mode: 'always',
  persistence: 'memory',
  disable_persistence: true,
  person_profiles: 'never',
  autocapture: false,
  capture_pageview: false,
  capture_pageleave: false,
  rageclick: false,
  capture_dead_clicks: false,
  capture_heatmaps: false,
  enable_heatmaps: false,
  capture_exceptions: false,
  capture_performance: false,
  disable_session_recording: true,
  disable_scroll_properties: true,
  disable_surveys: true,
  disable_product_tours: true,
  disable_conversations: true,
  disable_web_experiments: true,
  disable_external_dependency_loading: true,
  advanced_disable_flags: true,
  save_referrer: false,
  save_campaign_params: false,
  mask_personal_data_properties: true,
  request_batching: false
} satisfies Partial<PostHogConfig>;

type Outgoing = { name: string; properties: Properties };
type Pending = { name: string; page: AnalyticsPage; data?: AnalyticsData; campaign?: Campaign };

const maxPendingEvents = 32;
const pending: Pending[] = [];
let client: PostHog | undefined;
let started = false;
let outgoing: Outgoing | undefined;

const sanitize: BeforeSendFn = (event: CaptureResult | null) => {
  // Drop every event Orvo did not explicitly send, including any SDK-originated event.
  if (!event || !outgoing || event.event !== outgoing.name) return null;
  const properties: Properties = {};
  for (const [key, value] of Object.entries(event.properties ?? {})) {
    if (sdkProperties.has(key)) properties[key] = value;
  }
  return {
    uuid: event.uuid,
    event: event.event,
    timestamp: event.timestamp,
    properties: { ...properties, ...outgoing.properties }
  };
};

const validConfig = ({ projectToken, host }: AnalyticsConfig) => {
  if (!/^phc_[A-Za-z0-9]{16,}$/.test(projectToken)) return;
  try {
    const url = new URL(host);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
      return url.href.replace(/\/$/, '');
    }
  } catch {
    // No network if the installation is misconfigured.
  }
};

const send = ({ name, page, data, campaign }: Pending) => {
  if (!client) return;
  const hostname = window.location.hostname;
  const utm = publicCampaign(campaign);
  const query = new URLSearchParams(utm).toString();
  const properties: Properties = {
    ...data,
    ...utm,
    $host: hostname,
    $pathname: pagePaths[page],
    $current_url: `https://${hostname}${pagePaths[page]}${query ? '?' + query : ''}`
  };
  outgoing = { name, properties };
  try {
    client.capture(name, { ...properties });
  } catch {
    // Metrics must never block product behavior.
  } finally {
    outgoing = undefined;
  }
};

const init = (config?: AnalyticsConfig) => {
  if (!config || typeof window === 'undefined' || started) return;
  const host = validConfig(config);
  if (!host) return;
  started = true;
  // The no-external build never loads remote scripts such as replay or surveys.
  import('posthog-js/dist/module.no-external.js').then(
    ({ default: posthog }) => {
      try {
        posthog.init(config.projectToken, {
          ...clientConfig,
          api_host: host,
          before_send: sanitize
        });
        client = posthog;
      } catch {
        // Fall through and discard queued events.
      }
      for (const event of pending.splice(0)) send(event);
    },
    () => {
      pending.length = 0;
      started = false;
    }
  );
};

const enqueue = (event: Pending) => {
  if (!started || !Object.hasOwn(pagePaths, event.page)) return;
  const copy = { ...event, data: event.data && { ...event.data } };
  if (client) send(copy);
  else if (pending.length < maxPendingEvents) pending.push(copy);
};

const pageview = (page: AnalyticsPage, campaign?: Campaign) =>
  enqueue({ name: '$pageview', page, campaign });
// Callers must use an approved event name and enum-only properties, never free-form input.
const track = (name: string, page: AnalyticsPage, data?: AnalyticsData, campaign?: Campaign) => {
  if (!/^[a-z][a-z0-9_]{0,49}$/.test(name)) return;
  if (
    data &&
    Object.keys(data).some((key) => !/^[a-z][a-z0-9_]{0,49}$/.test(key) || sdkProperties.has(key))
  )
    return;
  enqueue({ name, page, data, campaign });
};

export { init, pageview, track };
export type { AnalyticsConfig, AnalyticsPage, Campaign };
