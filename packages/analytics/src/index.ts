type AnalyticsConfig = {
  scriptUrl: string;
  websiteId: string;
};
const orvoAnalytics: AnalyticsConfig = {
  scriptUrl: 'https://cloud.umami.is/script.js',
  websiteId: '4d12d4ea-871b-4ab9-915b-662d08f764a3'
};
type AnalyticsData = Record<string, string | number | boolean>;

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

const publicUrl = (page: AnalyticsPage, campaign?: Campaign) => {
  const params = new URLSearchParams();
  for (const key of Object.keys(campaignValues) as (keyof Campaign)[]) {
    const value = campaign?.[key]?.toLowerCase();
    if (value && (campaignValues[key] as readonly string[]).includes(value)) params.set(key, value);
  }
  const query = params.toString();
  return pagePaths[page] + (query ? '?' + query : '');
};
type Payload = {
  website: string;
  url: string;
  hostname: string;
  name?: string;
  data?: AnalyticsData;
};
type Tracker = {
  track: (payload: Payload) => void | Promise<unknown>;
};

const maxPendingEvents = 32;
const pending: Payload[] = [];
let websiteId: string | undefined;
let ready = false;

const getTracker = () => (globalThis as typeof globalThis & { umami?: Tracker }).umami;

const send = (tracker: Tracker, payload: Payload) => {
  try {
    void Promise.resolve(tracker.track(payload)).catch(() => {});
  } catch {
    // Metrics must never block product behavior.
  }
};

const validScript = ({ scriptUrl, websiteId }: AnalyticsConfig) => {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(websiteId)) return;
  try {
    const url = new URL(scriptUrl);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
      return url;
    }
  } catch {
    // No network if the installation is misconfigured.
  }
};

const init = (config?: AnalyticsConfig) => {
  if (!config || typeof document === 'undefined' || websiteId) return;
  const scriptUrl = validScript(config);
  if (!scriptUrl) return;

  const script = document.createElement('script');
  script.src = scriptUrl.href;
  script.defer = true;
  script.referrerPolicy = 'no-referrer';
  script.dataset.websiteId = config.websiteId;
  script.dataset.autoTrack = 'false';
  websiteId = config.websiteId;

  script.addEventListener(
    'load',
    () => {
      const tracker = getTracker();
      ready = !!tracker;
      if (tracker) {
        for (const payload of pending.splice(0)) send(tracker, payload);
      } else {
        pending.length = 0;
      }
    },
    { once: true }
  );
  script.addEventListener(
    'error',
    () => {
      pending.length = 0;
      websiteId = undefined;
      script.remove();
    },
    { once: true }
  );
  document.head.append(script);
};

const enqueue = (page: AnalyticsPage, name?: string, data?: AnalyticsData, campaign?: Campaign) => {
  if (!websiteId || typeof window === 'undefined' || !Object.hasOwn(pagePaths, page)) return;
  const payload: Payload = {
    website: websiteId,
    hostname: window.location.hostname,
    url: publicUrl(page, campaign),
    ...(name ? { name, data: data ? { ...data } : undefined } : {})
  };
  if (ready) {
    const tracker = getTracker();
    if (tracker) send(tracker, payload);
  } else if (pending.length < maxPendingEvents) {
    pending.push(payload);
  }
};

const pageview = (page: AnalyticsPage, campaign?: Campaign) =>
  enqueue(page, undefined, undefined, campaign);
// Callers must use an approved event name and enum-only properties, never free-form input.
const track = (name: string, page: AnalyticsPage, data?: AnalyticsData, campaign?: Campaign) => {
  if (/^[a-z][a-z0-9_]{0,49}$/.test(name)) enqueue(page, name, data, campaign);
};

export { init, orvoAnalytics, pageview, track };
export type { AnalyticsConfig, AnalyticsPage, Campaign };
