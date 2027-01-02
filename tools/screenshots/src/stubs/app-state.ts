import cartlaneLogo from '../assets/cartlane-logo.jpeg';
import { dashboards } from '../fixtures/dashboards';

const searchParams = new URLSearchParams(window.location.search);
const scene = searchParams.get('scene');
const selectedDashboard =
  dashboards.find((d) => d.slug === searchParams.get('dashboard')) ?? dashboards[0];

const resolvePathname = () => {
  switch (scene) {
    case 'home':
    case 'home-marker-docs':
      return '/a/app_orvo/home';
    case 'logs-docs':
      return '/a/app_orvo/logs';
    case 'trace':
    case 'trace-docs':
    case 'scout-docs':
      return '/a/app_orvo/traces/cartlane-checkout';
    case 'service-map':
    case 'service-map-docs':
      return '/a/app_orvo/service-map';
    case 'metrics-docs':
      return '/a/app_orvo/metrics/%24request.duration';
    case 'alerts-docs':
      return '/a/app_orvo/alerts';
    case 'heartbeats-docs':
      return '/a/app_orvo/heartbeats/hb_billing_sync';
    case 'hosts-docs':
      return '/a/app_orvo/hosts';
    case 'incidents-docs':
      return '/a/app_orvo/incidents/inc_checkout_err';
    case 'deployments-docs':
      return '/a/app_orvo/deployments';
    case 'deployment-detail-docs':
      return '/a/app_orvo/deployments/dep_v2_14_3';
    case 'metrics-errors':
      return '/a/app_orvo/metrics/%24request.error_rate';
    case 'trace-span':
      return '/a/app_orvo/traces/cartlane-checkout';
    case 'traces-slow':
      return '/a/app_orvo/traces';
    case 'alert-rule':
      return '/a/app_orvo/alerts/alrt_checkout_err';
    case 'heartbeat-daily':
      return '/a/app_orvo/heartbeats/hb_billing_sync';
    case 'mcp-settings':
      return '/a/app_orvo/settings/integrations/mcp';
    case 'scout-chat':
      return '/a/app_orvo/chat';
    default:
      return `/a/app_orvo/dashboards/${selectedDashboard.slug}`;
  }
};

const resolveParams = (): Record<string, string> => {
  const params: Record<string, string> = { app_id: 'app_orvo' };
  if (scene === 'metrics-docs') {
    params.metric_name = '%24request.duration';
  } else if (scene === 'metrics-errors') {
    params.metric_name = '%24request.error_rate';
  } else if (scene === 'heartbeats-docs') {
    params.heartbeat_monitor_id = 'hb_billing_sync';
  } else if (scene === 'incidents-docs') {
    params.incident_id = 'inc_checkout_err';
  } else if (scene === 'deployment-detail-docs') {
    params.deployment_id = 'dep_v2_14_3';
  }
  return params;
};

const traceLikeScene =
  scene === 'trace' ||
  scene === 'trace-docs' ||
  scene === 'scout-docs' ||
  scene === 'scout-chat' ||
  scene === 'trace-span' ||
  scene === 'traces-slow';

const monitoringScene =
  scene === 'hosts-docs' ||
  scene === 'heartbeats-docs' ||
  scene === 'deployments-docs' ||
  scene === 'deployment-detail-docs' ||
  scene === 'alerts-docs' ||
  scene === 'alert-rule' ||
  scene === 'heartbeat-daily' ||
  scene === 'mcp-settings';

const page = {
  params: resolveParams(),
  // Settings show the server address, so that scene uses the hosted origin.
  url: new URL(
    resolvePathname(),
    scene === 'mcp-settings' ? 'https://app.orvo.sh' : window.location.origin
  ),
  state: {},
  data: {
    capabilities: {
      billing: true,
      email: true,
      feedback: true,
      github: true,
      scout: true,
      slack: true,
      statusPages: true,
      uploads: true,
      uptime: true
    },
    deployment: { ingestBaseUrl: 'https://ingest.orvo.sh', selfHosted: false },
    apps: [{ id: 'app_orvo', name: 'Cartlane', logo: cartlaneLogo }],
    currentApp: { id: 'app_orvo' },
    dashboards: (traceLikeScene ? dashboards.slice(0, 3) : dashboards).map((d) => ({
      id: d.slug,
      name: d.name,
      pinned: !monitoringScene
    }))
  }
};

const navigating = {
  to: null,
  from: null,
  type: null,
  delta: null
};

export { navigating, page };
