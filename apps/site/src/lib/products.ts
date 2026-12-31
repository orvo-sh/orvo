/** Every product page, in menu order. The header, footer, sitemap, and related links all read from here. */
const products = [
  {
    slug: 'distributed-tracing',
    title: 'Distributed tracing',
    content: 'Follow requests across services and dependencies.'
  },
  {
    slug: 'service-map',
    title: 'Service map',
    content: 'See how services, databases, and external APIs connect.'
  },
  {
    slug: 'log-management',
    title: 'Log management',
    content: 'Search, filter, and investigate application logs.'
  },
  {
    slug: 'metrics-monitoring',
    title: 'Metrics monitoring',
    content: 'Track performance, errors, and system health.'
  },
  {
    slug: 'alerting',
    title: 'Alerting',
    content: 'Get notified when your telemetry crosses a threshold.'
  },
  {
    slug: 'heartbeat-monitoring',
    title: 'Heartbeat monitoring',
    content: 'Know when jobs and processes miss a check-in.'
  },
  {
    slug: 'deployment-tracking',
    title: 'Deployment tracking',
    content: 'Record releases from CI/CD, see them on charts, and spot post-deploy regressions.'
  },
  {
    slug: 'scout-ai',
    title: 'Scout AI',
    content: 'Ask questions and investigate your telemetry.'
  },
  {
    slug: 'mcp-server',
    title: 'MCP',
    content: 'Give your AI agent read-only access to Orvo telemetry.'
  }
] as const;

type ProductSlug = (typeof products)[number]['slug'];

export { products, type ProductSlug };
