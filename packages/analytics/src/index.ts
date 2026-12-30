import { posthog } from 'posthog-js';

type AnalyticsConfig = {
  projectToken?: string;
  host?: string;
};

let initialized = false;

const init = (config?: AnalyticsConfig) => {
  if (initialized || typeof window === 'undefined') return;
  const projectToken = config?.projectToken?.trim();
  const host = config?.host?.trim();
  if (!projectToken || !host) return;
  initialized = true;
  posthog.init(projectToken, {
    api_host: host,
    defaults: '2026-01-30',
    capture_pageview: 'history_change'
  });
};

const track = (event: string, properties?: Record<string, unknown>) => {
  if (!initialized) return;
  posthog.capture(event, properties);
};

export { init, track };
export type { AnalyticsConfig };
