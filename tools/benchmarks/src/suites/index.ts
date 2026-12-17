type SuiteMetadata = {
  name:
    | 'metric-history'
    | 'metric-definitions'
    | 'metric-view-lookups'
    | 'traces'
    | 'ingest-delivery'
    | 'dashboard-panels';
  description: string;
  profiles: readonly string[];
  defaultProfile: string;
};

const SUITES: readonly SuiteMetadata[] = [
  {
    name: 'metric-history',
    description:
      'Cumulative counter/histogram history scans (751 exact cases + 12 perf scenarios + concurrency 8)',
    profiles: ['full', 'smoke', 'fixtures', 'check', 'perf'],
    defaultProfile: 'full'
  },
  {
    name: 'metric-definitions',
    description:
      'Metric definition lookup SQL variants across 12M retained rows (7 cases x 2 variants)',
    profiles: ['full', 'smoke'],
    defaultProfile: 'full'
  },
  {
    name: 'metric-view-lookups',
    description:
      'getMetricView lookup counts and latency across 26 fixture + 2-day bench scenarios',
    profiles: ['full', 'smoke'],
    defaultProfile: 'full'
  },
  {
    name: 'traces',
    description:
      'TracesService list pagination (all sorts/filters, deep pages) and trace charts: exact fixtures + 7-day bench app',
    profiles: ['full', 'smoke', 'fixtures'],
    defaultProfile: 'full'
  },
  {
    name: 'ingest-delivery',
    description:
      'Go telemetry-writer delivery throughput, accepted-to-queryable delay, and PG/CH/NATS state verification',
    profiles: ['full', 'smoke'],
    defaultProfile: 'full'
  },
  {
    name: 'dashboard-panels',
    description:
      'Dashboard getPanelData queries across traces/logs/metrics (38 exact fixtures + 14 perf scenarios + concurrency 8)',
    profiles: ['full', 'smoke', 'fixtures'],
    defaultProfile: 'full'
  }
] as const;

const findSuite = (name: string) => SUITES.find((suite) => suite.name === name);

export { SUITES, findSuite, type SuiteMetadata };
