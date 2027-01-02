import { posthog } from 'posthog-js';

type AnalyticsConfig = {
  projectToken?: string;
  host?: string;
  uiHost?: string;
  /** Load nothing from PostHog's CDN, for pages whose CSP forbids it. */
  bundledOnly?: boolean;
};

let initialized = false;

const init = (config?: AnalyticsConfig) => {
  if (initialized || typeof window === 'undefined') return;
  const projectToken = config?.projectToken?.trim();
  const host = config?.host?.trim();
  if (!projectToken || !host) return;
  const uiHost = config?.uiHost?.trim();
  initialized = true;
  posthog.init(projectToken, {
    api_host: host,
    ...(uiHost ? { ui_host: uiHost } : {}),
    defaults: '2026-01-30',
    capture_pageview: 'history_change',
    ...(config?.bundledOnly ? { disable_external_dependency_loading: true } : {})
  });
};

const track = (event: string, properties?: Record<string, unknown>) => {
  if (!initialized) return;
  posthog.capture(event, properties);
};

export { init, track };
export type { AnalyticsConfig };
