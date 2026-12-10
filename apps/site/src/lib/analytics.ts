import {
  init,
  orvoAnalytics,
  pageview,
  track,
  type AnalyticsPage,
  type Campaign
} from '@repo/analytics';

const docsSections = {
  concepts: 'docsConcepts',
  'getting-started': 'docsGettingStarted',
  guides: 'docsGuides',
  integrations: 'docsIntegrations',
  opentelemetry: 'docsOpenTelemetry',
  product: 'docsProduct',
  reference: 'docsReference'
} as const;

const signupPlacements = new Set([
  'hero',
  'bottom_cta',
  'home_pricing',
  'pricing_header',
  'pricing_card',
  'pricing_footer',
  'header',
  'mobile_header',
  'footer'
]);

const getPublicPage = (pathname: string): AnalyticsPage | undefined => {
  const [, area, section] = pathname.split('/');
  if (pathname === '/') return 'home';
  if (area === 'pricing' && !section) return 'pricing';
  if (area !== 'docs') return;
  return Object.hasOwn(docsSections, section)
    ? docsSections[section as keyof typeof docsSections]
    : 'docs';
};

const readCampaign = (url: URL): Campaign => ({
  utm_source: url.searchParams.get('utm_source') ?? undefined,
  utm_medium: url.searchParams.get('utm_medium') ?? undefined,
  utm_campaign: url.searchParams.get('utm_campaign') ?? undefined
});

let firstCampaign: Campaign | undefined;
const start = () => {
  const { VITE_UMAMI_ENABLED, VITE_UMAMI_SCRIPT_URL, VITE_UMAMI_SITE_WEBSITE_ID } = import.meta.env;
  if (VITE_UMAMI_ENABLED !== 'true') return;
  init({
    scriptUrl: VITE_UMAMI_SCRIPT_URL || orvoAnalytics.scriptUrl,
    websiteId: VITE_UMAMI_SITE_WEBSITE_ID || orvoAnalytics.websiteId
  });
};

const trackPublicPage = (url: URL) => {
  const page = getPublicPage(url.pathname);
  if (!page) return;
  start();
  firstCampaign ??= readCampaign(url);
  pageview(page, firstCampaign);
};

const trackSignupClick = (event: MouseEvent) => {
  if (event.defaultPrevented || !(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[data-analytics-signup]');
  const placement = link?.dataset.analyticsSignup;
  if (!link || !placement || !signupPlacements.has(placement)) return;
  const target = new URL(link.href);
  if (target.origin !== 'https://app.orvo.sh' || target.pathname !== '/sign-up') return;
  const page = getPublicPage(window.location.pathname);
  if (!page) return;
  start();
  track('signup_clicked', page, { placement }, firstCampaign);
};

export { trackPublicPage, trackSignupClick };
