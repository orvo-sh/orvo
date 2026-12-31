import type { DeploymentMarker } from "@app/lib/deployments/cluster-markers";
import type { MetricCatalogItem } from "@app/lib/metric-definitions";

const FIXED_NOW_ISO = "2026-11-26T12:30:00.000Z";
const FIXED_NOW_MS = Date.parse(FIXED_NOW_ISO);
const minsAgo = (minutes: number) => new Date(FIXED_NOW_MS - minutes * 60_000);
const isoMinsAgo = (minutes: number) => minsAgo(minutes).toISOString();

const deploymentsList = [
  {
    id: "dep_v2_14_3",
    appId: "app_orvo",
    service: "payments-service",
    environment: "production",
    version: "v2.14.3",
    commitSha: "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    commitMessage: "feat: tighten pg-pool checkout acquisition timeout to 1800ms",
    repositoryUrl: "https://github.com/cartlane/cartlane",
    commitUrl:
      "https://github.com/cartlane/cartlane/commit/9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    author: "Alex Rivera",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: minsAgo(6),
  },
  {
    id: "dep_v2_14_2",
    appId: "app_orvo",
    service: "checkout-api",
    environment: "production",
    version: "v2.14.2",
    commitSha: "4a10bc98d2f4e10987654321fedcba9876543210",
    commitMessage: "chore: upgrade stripe sdk and retry backoff jitter",
    repositoryUrl: "https://github.com/cartlane/cartlane",
    commitUrl:
      "https://github.com/cartlane/cartlane/commit/4a10bc98d2f4e10987654321fedcba9876543210",
    author: "Maria Gomez",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: minsAgo(120),
  },
  {
    id: "dep_v1_9_0",
    appId: "app_orvo",
    service: "inventory-service",
    environment: "production",
    version: "v1.9.0",
    commitSha: "77de01a2b3c4d5e6f708192a3b4c5d6e7f8091a2",
    commitMessage: "fix: skip stale reservation lock cleanup on read replicas",
    repositoryUrl: "https://github.com/cartlane/cartlane",
    commitUrl:
      "https://github.com/cartlane/cartlane/commit/77de01a2b3c4d5e6f708192a3b4c5d6e7f8091a2",
    author: "Sam Chen",
    authorAvatarUrl: null,
    status: "failed" as const,
    deployedAt: minsAgo(300),
  },
  {
    id: "dep_v1_8_4",
    appId: "app_orvo",
    service: "cart-service",
    environment: "production",
    version: "v1.8.4",
    commitSha: "3b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c",
    commitMessage: "perf: cache regional tax lookup per currency",
    repositoryUrl: "https://github.com/cartlane/cartlane",
    commitUrl:
      "https://github.com/cartlane/cartlane/commit/3b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c",
    author: "Jordan Lee",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: minsAgo(24 * 60),
  },
  {
    id: "dep_v3_2_1",
    appId: "app_orvo",
    service: "shipping-service",
    environment: "production",
    version: "v3.2.1",
    commitSha: "c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0",
    commitMessage: "feat: add carrier rate fallback for EU central routes",
    repositoryUrl: "https://github.com/cartlane/cartlane",
    commitUrl:
      "https://github.com/cartlane/cartlane/commit/c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0",
    author: "Alex Rivera",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: minsAgo(48 * 60),
  },
];

const deploymentsListData = {
  deployments: deploymentsList,
  total: deploymentsList.length,
  page: 1,
  pageSize: 15,
  totalPages: 1,
  statusCounts: {
    all: 5,
    success: 4,
    failed: 1,
    in_progress: 0,
    rolled_back: 0,
  },
  facets: {
    services: [
      "payments-service",
      "checkout-api",
      "inventory-service",
      "cart-service",
      "shipping-service",
    ],
    environments: ["production", "staging"],
  },
  filters: {
    service: "",
    environment: "production",
    status: "all" as const,
    time: { kind: "preset", preset: "last_7_days" } as const,
  },
};

const makeComparisonSeries = (
  anchorMs: number,
  beforeBase: number,
  afterBase: number,
  jitter: number,
) => {
  const stepMs = 45_000;
  return Array.from({ length: 40 }, (_, index) => {
    const startMs = anchorMs - (20 - index) * stepMs;
    const isAfter = index >= 20;
    const wave = ((index * 7) % 5) - 2;
    return {
      startAtUtc: new Date(startMs).toISOString(),
      value: Number(
        Math.max(0, (isAfter ? afterBase : beforeBase) + wave * jitter).toFixed(
          3,
        ),
      ),
      points: 320 + ((index * 17) % 45),
    };
  });
};

const v2143Marker: DeploymentMarker = {
  id: deploymentsList[0].id,
  service: deploymentsList[0].service,
  environment: deploymentsList[0].environment,
  version: deploymentsList[0].version,
  commitMessage: deploymentsList[0].commitMessage,
  author: deploymentsList[0].author,
  authorAvatarUrl: deploymentsList[0].authorAvatarUrl,
  status: deploymentsList[0].status,
  deployedAt: deploymentsList[0].deployedAt,
};

const v2142Marker: DeploymentMarker = {
  id: deploymentsList[1].id,
  service: deploymentsList[1].service,
  environment: deploymentsList[1].environment,
  version: deploymentsList[1].version,
  commitMessage: deploymentsList[1].commitMessage,
  author: deploymentsList[1].author,
  authorAvatarUrl: deploymentsList[1].authorAvatarUrl,
  status: deploymentsList[1].status,
  deployedAt: deploymentsList[1].deployedAt,
};

const deploymentDetailData = {
  deployment: deploymentsList[0],
  relatedIncidents: [
    {
      id: "inc_checkout_err",
      title: "High checkout error rate",
      status: "open" as const,
      severity: "critical" as const,
      serviceName: "payments-service",
      openedAt: minsAgo(3),
    },
  ],
  window: "15m" as const,
  comparisonError: null,
  comparison: {
    window: "15m" as const,
    matchedEnvironment: true,
    isPartialWindow: false,
    requestedWindowSeconds: 900,
    effectiveWindowSeconds: 900,
    beforeStartAtUtc: isoMinsAgo(21),
    beforeEndAtUtc: isoMinsAgo(6),
    afterStartAtUtc: isoMinsAgo(6),
    afterEndAtUtc: FIXED_NOW_ISO,
    beforePoints: 6630,
    afterPoints: 6420,
    explore: {
      endAtUtc: FIXED_NOW_ISO,
      logVersionFilter: {
        attribute: "resource.service.version",
        value: deploymentsList[0].commitSha,
      },
      traceVersionFilter: {
        attribute: "resource.service.version",
        value: deploymentsList[0].commitSha,
      },
    },
    errorRate: {
      before: 0.42,
      after: 2.38,
      series: makeComparisonSeries(
        deploymentsList[0].deployedAt.getTime(),
        0.42,
        2.38,
        0.09,
      ),
    },
    latencyMs: {
      p95Before: 192,
      p95After: 418,
      p50Before: 44,
      p50After: 96,
      series: makeComparisonSeries(
        deploymentsList[0].deployedAt.getTime(),
        192,
        418,
        14,
      ),
    },
    throughputPerMin: {
      before: 442,
      after: 428,
      series: makeComparisonSeries(
        deploymentsList[0].deployedAt.getTime(),
        442,
        428,
        9,
      ),
    },
    markers: [v2143Marker],
  },
};

// Overview scene places v2.14.3 ~22 minutes into the 1h window (37% from left)
// so the hovered marker popover opens cleanly to the right over the inflection.
const overviewDeployDate = minsAgo(37);
const overviewMarker: DeploymentMarker = {
  ...v2143Marker,
  deployedAt: overviewDeployDate,
};

const overviewBuckets = Array.from({ length: 60 }, (_, index) => {
  const startAtUtc = isoMinsAgo(60 - index);
  const afterDeploy = index >= 23;
  const wave = ((index * 11) % 7) - 3;
  const errorRate = afterDeploy
    ? Math.max(0.016, 0.0238 + wave * 0.0014)
    : Math.max(0.002, 0.0042 + wave * 0.0005);
  const p95LatencyMs = afterDeploy
    ? Math.max(320, 418 + wave * 12)
    : Math.max(140, 192 + wave * 7);
  return {
    startAtUtc,
    errorRate,
    p95LatencyMs,
  };
});

const overviewData = {
  time: "1h" as const,
  hasReceivedFirstSignal: true,
  ingestionKey: null,
  logTrend: { total: 482_940, trend: 14.2 },
  traceTrend: { total: 128_410, trend: -2.4 },
  metricsTrend: { total: 1_942_080, trend: 3.1 },
  traceMetrics: {
    summary: { errorRate: 0.0238, p95LatencyMs: 418 },
    baselineSummary: { errorRate: 0.0042, p95LatencyMs: 192 },
    buckets: overviewBuckets,
  },
  deploymentMarkers: [overviewMarker],
  incidents: [
    {
      id: "inc_checkout_err",
      status: "open" as const,
      openedAt: minsAgo(34),
      lastObservedValue: 2.38,
      entityType: "app" as const,
      entityName: null,
      sourceType: "alert" as const,
      title: "High checkout error rate",
      rule: {
        id: "alrt_checkout_err",
        name: "High checkout error rate",
        metricName: "$request.error_rate",
      },
    },
  ],
  servicesNeedingAttention: [
    {
      name: "payments-service",
      total: 42_180,
      errors: 1004,
      errorRate: 0.0238,
      p95LatencyMs: 418,
      severity: "critical" as const,
      buckets: overviewBuckets.slice(-24).map((b) => Math.round(b.errorRate * 1000)),
    },
    {
      name: "checkout-api",
      total: 52_840,
      errors: 486,
      errorRate: 0.0092,
      p95LatencyMs: 284,
      severity: "warning" as const,
      buckets: overviewBuckets.slice(-24).map((_, i) => 12 + (i % 5) * 3),
    },
  ],
};

const metricCatalog: MetricCatalogItem[] = [
  {
    name: "$request.count",
    type: "sum",
    unit: "{request}",
    description: "Server span request count derived from traces.",
    points: 128_410,
    services: 5,
    containers: 0,
    lastSeen: FIXED_NOW_ISO,
    lastValue: 428,
    isMonotonic: true,
  },
  {
    name: "$request.duration",
    type: "histogram",
    unit: "ms",
    description: "Server span latency distribution derived from traces.",
    points: 128_410,
    services: 5,
    containers: 0,
    lastSeen: FIXED_NOW_ISO,
    lastValue: 418,
    isMonotonic: false,
  },
  {
    name: "$request.error_count",
    type: "sum",
    unit: "{error}",
    description: "Failed server span count derived from traces.",
    points: 1_512,
    services: 5,
    containers: 0,
    lastSeen: FIXED_NOW_ISO,
    lastValue: 18,
    isMonotonic: true,
  },
  {
    name: "$request.error_rate",
    type: "gauge",
    unit: "%",
    description: "Percentage of server spans ending in error.",
    points: 128_410,
    services: 5,
    containers: 0,
    lastSeen: FIXED_NOW_ISO,
    lastValue: 2.38,
    isMonotonic: false,
  },
  {
    name: "db.client.connection.usage",
    type: "gauge",
    unit: "1",
    description: "Number of database pool connections currently in use.",
    points: 24_120,
    services: 2,
    containers: 0,
    lastSeen: FIXED_NOW_ISO,
    lastValue: 0.95,
    isMonotonic: false,
  },
  {
    name: "http.server.request.duration",
    type: "histogram",
    unit: "ms",
    description: "Duration of inbound HTTP server requests.",
    points: 94_200,
    services: 4,
    containers: 0,
    lastSeen: FIXED_NOW_ISO,
    lastValue: 312,
    isMonotonic: false,
  },
  {
    name: "system.cpu.utilization",
    type: "gauge",
    unit: "1",
    description: "CPU utilization across enrolled hosts.",
    points: 18_240,
    services: 4,
    containers: 0,
    lastSeen: FIXED_NOW_ISO,
    lastValue: 0.64,
    isMonotonic: false,
  },
  {
    name: "system.memory.utilization",
    type: "gauge",
    unit: "1",
    description: "Memory utilization across enrolled hosts.",
    points: 18_240,
    services: 4,
    containers: 0,
    lastSeen: FIXED_NOW_ISO,
    lastValue: 0.71,
    isMonotonic: false,
  },
];

const makeMetricBuckets = (
  base: number,
  spikeAfterIndex: number | null,
  spikeAdd: number,
  jitter: number,
) =>
  Array.from({ length: 60 }, (_, index) => {
    const startAtUtc = isoMinsAgo(60 - index);
    const endAtUtc = isoMinsAgo(59 - index);
    const wave = ((index * 13) % 7) - 3;
    const extra =
      spikeAfterIndex !== null && index >= spikeAfterIndex ? spikeAdd : 0;
    return {
      startAtUtc,
      endAtUtc,
      value: Math.max(12, Math.round(base + extra + wave * jitter)),
      points: 180 + ((index * 19) % 50),
    };
  });

const metricsLayoutData = {
  time: { kind: "preset", preset: "last_hour" } as const,
  search: "",
  live: false,
  aggregation: "p95" as const,
  catalog: metricCatalog,
  error: "",
};

const metricsDetailData = {
  time: { kind: "preset", preset: "last_hour" } as const,
  live: false,
  search: "",
  metricName: "$request.duration",
  selectedMetric: metricCatalog[1],
  aggregation: "p95" as const,
  aggregationOptions: [
    { value: "p50" as const, label: "Median (p50)" },
    { value: "p95" as const, label: "95th percentile (p95)" },
    { value: "p99" as const, label: "99th percentile (p99)" },
    { value: "avg" as const, label: "Average" },
    { value: "min" as const, label: "Lowest" },
    { value: "max" as const, label: "Highest" },
    { value: "count" as const, label: "Count" },
  ],
  metricsResult: {
    success: true as const,
    data: {
      summary: {
        totalPoints: 128_410,
        metricCount: 1,
        serviceCount: 3,
        environmentCount: 2,
        lastSeen: FIXED_NOW_ISO,
      },
      series: [
        {
          name: "payments-service",
          points: 42_180,
          buckets: makeMetricBuckets(192, 54, 226, 11),
        },
        {
          name: "checkout-api",
          points: 52_840,
          buckets: makeMetricBuckets(148, 54, 136, 8),
        },
        {
          name: "cart-service",
          points: 33_390,
          buckets: makeMetricBuckets(76, null, 0, 5),
        },
      ],
    },
  },
  deploymentMarkers: [v2143Marker, v2142Marker],
};

// Error rate over the last hour. Payments jumps when v2.14.3 ships; checkout follows it up.
const errorRateBuckets = (
  before: number,
  after: number,
  jitter: number,
  seed: number,
) =>
  makeMetricBuckets(before, null, 0, 0).map((bucket, index, all) => {
    const shipped = all.length * (54 / 60);
    const noise =
      Math.sin(index * 1.9 + seed) * jitter +
      Math.sin(index * 0.7 + seed * 3) * jitter;
    const rise = Math.min(1, Math.max(0, (index - shipped + 1) / 2));
    return {
      ...bucket,
      value: Math.max(0.02, before + (after - before) * rise + noise),
    };
  });
const metricsErrorRateData = {
  ...metricsDetailData,
  metricName: "$request.error_rate",
  selectedMetric: metricCatalog[3],
  aggregation: "avg" as const,
  aggregationOptions: [{ value: "avg" as const, label: "Average" }],
  metricsResult: {
    ...metricsDetailData.metricsResult,
    data: {
      ...metricsDetailData.metricsResult.data,
      series: [
        {
          name: "payments-service",
          points: 42_180,
          buckets: errorRateBuckets(0.42, 3.81, 0.05, 1),
        },
        {
          name: "checkout-api",
          points: 52_840,
          buckets: errorRateBuckets(0.31, 2.38, 0.04, 2),
        },
        {
          name: "cart-service",
          points: 33_390,
          buckets: errorRateBuckets(0.1, 0.1, 0.02, 3),
        },
      ],
    },
  },
};

const alertsData = {
  alertRulesResult: {
    success: true as const,
    data: {
      rules: [
        {
          id: "alrt_checkout_err",
          name: "High checkout error rate",
          comparator: "gt",
          threshold: 2,
          windowMinutes: 5,
          renotifyMinutes: 15,
          isEnabled: true,
          isDraft: false,
          lastEvaluationStatus: "firing",
          metricType: "gauge",
          metricIsMonotonic: false,
          metricName: "$request.error_rate",
          metricAggregation: "avg",
          metricUnit: "%",
          lastTriggeredAt: minsAgo(3),
          openIncident: {
            id: "inc_checkout_err",
            openedAt: minsAgo(3),
            lastObservedValue: 2.38,
          },
          openIncidentCount: 1,
          destinationCount: 2,
        },
        {
          id: "alrt_slow_p95",
          name: "Slow payments latency",
          comparator: "gt",
          threshold: 500,
          windowMinutes: 15,
          renotifyMinutes: 30,
          isEnabled: true,
          isDraft: false,
          lastEvaluationStatus: "ok",
          metricType: "histogram",
          metricIsMonotonic: false,
          metricName: "$request.duration",
          metricAggregation: "p95",
          metricUnit: "ms",
          lastTriggeredAt: minsAgo(60 * 26),
          openIncident: null,
          openIncidentCount: 0,
          destinationCount: 2,
        },
        {
          id: "alrt_container_cpu",
          name: "Container CPU saturation",
          comparator: "gt",
          threshold: 0.85,
          windowMinutes: 10,
          renotifyMinutes: 30,
          isEnabled: true,
          isDraft: false,
          lastEvaluationStatus: "ok",
          metricType: "gauge",
          metricIsMonotonic: false,
          metricName: "container.cpu.utilization",
          metricAggregation: "avg",
          metricUnit: "1",
          lastTriggeredAt: null,
          openIncident: null,
          openIncidentCount: 0,
          destinationCount: 1,
        },
        {
          id: "alrt_mem_pressure",
          name: "High host memory utilization",
          comparator: "gt",
          threshold: 0.85,
          windowMinutes: 10,
          renotifyMinutes: null,
          isEnabled: true,
          isDraft: false,
          lastEvaluationStatus: "ok",
          metricType: "gauge",
          metricIsMonotonic: false,
          metricName: "system.memory.utilization",
          metricAggregation: "avg",
          metricUnit: "1",
          lastTriggeredAt: null,
          openIncident: null,
          openIncidentCount: 0,
          destinationCount: 1,
        },
        {
          id: "alrt_staging_err",
          name: "Staging API error spike",
          comparator: "gt",
          threshold: 10,
          windowMinutes: 15,
          renotifyMinutes: null,
          isEnabled: false,
          isDraft: false,
          lastEvaluationStatus: "ok",
          metricType: "gauge",
          metricIsMonotonic: false,
          metricName: "$request.error_rate",
          metricAggregation: "avg",
          metricUnit: "%",
          lastTriggeredAt: null,
          openIncident: null,
          openIncidentCount: 0,
          destinationCount: 1,
        },
      ],
    },
  },
};

const heartbeatDestinations = [
  { id: "dest_slack_ops", name: "#ops-alerts", kind: "slack" as const },
  { id: "dest_email_oncall", name: "On-call email", kind: "email" as const },
];

const heartbeatMonitor = {
  id: "hb_billing_sync",
  name: "Nightly billing sync",
  status: "healthy" as const,
  isPaused: false,
  expectedEverySeconds: 3600,
  graceSeconds: 300,
  lastCheckInAt: minsAgo(18),
  secretUrl: "https://ingest.orvo.sh/v1/heartbeats/hb_94a2e8f1c0b3...",
  destinationIds: heartbeatDestinations.map((d) => d.id),
  destinations: heartbeatDestinations,
};

const heartbeatBuckets = Array.from({ length: 30 }, (_, index) => {
  const startAt = new Date(FIXED_NOW_MS - (30 - index) * 3600_000);
  const endAt = new Date(startAt.getTime() + 3600_000);
  const status =
    index === 11
      ? ("missed" as const)
      : index === 18
        ? ("grace" as const)
        : ("healthy" as const);
  return {
    startAt,
    endAt,
    count: status === "missed" ? 0 : 1,
    status,
  };
});

const heartbeatDetailData = {
  monitor: heartbeatMonitor,
  history: {
    buckets: heartbeatBuckets,
    recentCheckIns: [
      { checkedInAt: minsAgo(18) },
      { checkedInAt: minsAgo(78) },
      { checkedInAt: minsAgo(138) },
      { checkedInAt: minsAgo(198) },
      { checkedInAt: minsAgo(258) },
    ],
  },
  destinations: heartbeatDestinations,
  incidents: [],
  incidentEvents: [
    {
      id: "hevt_3",
      occurredAt: minsAgo(18 * 60 + 48),
      eventType: "heartbeat.recovered" as const,
      incidentTitle: "Nightly billing sync missed",
      incidentId: "inc_hb_past",
    },
    {
      id: "hevt_2",
      occurredAt: minsAgo(18 * 60 + 48),
      eventType: "incident.resolved" as const,
      incidentTitle: "Nightly billing sync missed",
      incidentId: "inc_hb_past",
    },
    {
      id: "hevt_1",
      occurredAt: minsAgo(19 * 60 + 5),
      eventType: "heartbeat.missed" as const,
      incidentTitle: "Nightly billing sync missed",
      incidentId: "inc_hb_past",
    },
  ],
};

// The same monitor on a real nightly schedule: one late run, one missed run, both recovered.
const DAY_MS = 24 * 3600_000;
const nightAt = (daysAgo: number, minutes: number) =>
  new Date(
    Date.parse("2026-11-26T00:00:00.000Z") -
      daysAgo * DAY_MS +
      minutes * 60_000,
  );
const dailyHeartbeatData = {
  ...heartbeatDetailData,
  monitor: {
    ...heartbeatMonitor,
    expectedEverySeconds: 24 * 3600,
    graceSeconds: 900,
    lastCheckInAt: nightAt(0, 4),
  },
  history: {
    buckets: Array.from({ length: 30 }, (_, index) => {
      const startAt = new Date(FIXED_NOW_MS - (30 - index) * DAY_MS);
      const status =
        index === 27
          ? ("missed" as const)
          : index === 13
            ? ("grace" as const)
            : ("healthy" as const);
      return {
        startAt,
        endAt: new Date(startAt.getTime() + DAY_MS),
        count: status === "missed" ? 0 : 1,
        status,
      };
    }),
    recentCheckIns: [
      { checkedInAt: nightAt(0, 4) },
      { checkedInAt: nightAt(1, 4) },
      { checkedInAt: nightAt(2, 41) },
      { checkedInAt: nightAt(3, 4) },
      { checkedInAt: nightAt(4, 4) },
    ],
  },
  incidentEvents: [
    {
      id: "hevt_3",
      occurredAt: nightAt(2, 41),
      eventType: "heartbeat.recovered" as const,
      incidentTitle: "Nightly billing sync missed",
      incidentId: "inc_hb_past",
    },
    {
      id: "hevt_2",
      occurredAt: nightAt(2, 41),
      eventType: "incident.resolved" as const,
      incidentTitle: "Nightly billing sync missed",
      incidentId: "inc_hb_past",
    },
    {
      id: "hevt_1",
      occurredAt: nightAt(2, 19),
      eventType: "heartbeat.missed" as const,
      incidentTitle: "Nightly billing sync missed",
      incidentId: "inc_hb_past",
    },
  ],
};

const slowTrace = (
  id: string,
  secondsAgo: number,
  durationMs: number,
  name: string,
  failed: boolean,
  services: string[],
  spanCount: number,
) => ({
  id,
  trace_id: id,
  span_id: id,
  name,
  trace_name: name,
  service_name: services[0],
  service_names: services,
  start_time: new Date(FIXED_NOW_MS - secondsAgo * 1000).toISOString(),
  end_time: new Date(
    FIXED_NOW_MS - secondsAgo * 1000 + durationMs,
  ).toISOString(),
  duration_ns: durationMs * 1_000_000,
  span_count: spanCount,
  status_code: failed ? 2 : 1,
  error_count: failed ? 4 : 0,
  span_attributes: {
    "http.request.method": name.split(" ")[0]!,
    "http.route": name.split(" ")[1]!,
  },
});
const checkoutServices = [
  "checkout-api",
  "payments-service",
  "inventory-service",
  "shipping-service",
];
const slowTracesData = {
  live: false,
  time: { kind: "preset", preset: "last_30_minutes" } as const,
  sortBy: "duration" as const,
  sortOrder: "desc" as const,
  filters: {
    activeFilters: [
      { attribute: "trace.duration", operator: "gte", value: "1s" },
      { attribute: "service.name", operator: "eq", value: "payments-service" },
    ],
  },
  traces: Array.from({ length: 14 }, (_, index) =>
    slowTrace(
      `slow_${index}`,
      12 + index * 23 + ((index * 37) % 19),
      [
        1912, 1887, 1864, 1851, 1842, 1839, 1833, 1828, 1821, 1816, 1398, 1284,
        1173, 1046,
      ][index]!,
      index === 11 ? "POST /v1/refunds" : "POST /v1/checkout",
      index < 10,
      index === 11 ? ["payments-service", "checkout-api"] : checkoutServices,
      index === 11 ? 11 : 28 - (index % 3),
    ),
  ),
  nextCursor: null,
  filterAttributes: [],
};

const hostsData = {
  appId: "app_orvo",
  hosts: [
    {
      id: "host_row_1",
      hostId: "i-08a4c21f9e301",
      displayName: "prod-api-eu-1",
      hostName: "ip-10-0-14-21",
      environment: "production",
      operatingSystem: "linux",
      architecture: "amd64",
      createdAt: minsAgo(14 * 24 * 60),
    },
    {
      id: "host_row_2",
      hostId: "i-08a4c21f9e302",
      displayName: "prod-api-eu-2",
      hostName: "ip-10-0-14-22",
      environment: "production",
      operatingSystem: "linux",
      architecture: "amd64",
      createdAt: minsAgo(14 * 24 * 60),
    },
    {
      id: "host_row_3",
      hostId: "i-09b7e12a4c810",
      displayName: "prod-payments-eu-1",
      hostName: "ip-10-0-18-44",
      environment: "production",
      operatingSystem: "linux",
      architecture: "arm64",
      createdAt: minsAgo(9 * 24 * 60),
    },
    {
      id: "host_row_4",
      hostId: "i-07c3f88d1a009",
      displayName: "worker-billing-eu-1",
      hostName: "ip-10-0-22-17",
      environment: "production",
      operatingSystem: "linux",
      architecture: "amd64",
      createdAt: minsAgo(20 * 24 * 60),
    },
  ],
  telemetry: {
    checkedAt: FIXED_NOW_MS,
    data: {
      hostIds: [
        "i-08a4c21f9e301",
        "i-08a4c21f9e302",
        "i-09b7e12a4c810",
        "i-07c3f88d1a009",
      ],
      hosts: [
        {
          hostId: "i-08a4c21f9e301",
          hostName: "ip-10-0-14-21",
          operatingSystem: "linux",
          architecture: "amd64",
          environment: "production",
          agentVersion: "0.1.5",
          latestAgentVersion: "0.1.5",
          updateAvailable: false,
          lastSeen: isoMinsAgo(0.4),
          reporting: true,
          cpuUtilization: 42,
          memoryUtilization: 64,
          diskUsedBytes: 48 * 1024 ** 3,
          diskTotalBytes: 120 * 1024 ** 3,
          load1m: 1.42,
        },
        {
          hostId: "i-08a4c21f9e302",
          hostName: "ip-10-0-14-22",
          operatingSystem: "linux",
          architecture: "amd64",
          environment: "production",
          agentVersion: "0.1.4",
          latestAgentVersion: "0.1.5",
          updateAvailable: true,
          lastSeen: isoMinsAgo(0.5),
          reporting: true,
          cpuUtilization: 39,
          memoryUtilization: 61,
          diskUsedBytes: 46 * 1024 ** 3,
          diskTotalBytes: 120 * 1024 ** 3,
          load1m: 1.28,
        },
        {
          hostId: "i-09b7e12a4c810",
          hostName: "ip-10-0-18-44",
          operatingSystem: "linux",
          architecture: "arm64",
          environment: "production",
          agentVersion: "0.1.5",
          latestAgentVersion: "0.1.5",
          updateAvailable: false,
          lastSeen: isoMinsAgo(0.3),
          reporting: true,
          cpuUtilization: 78,
          memoryUtilization: 81,
          diskUsedBytes: 62 * 1024 ** 3,
          diskTotalBytes: 100 * 1024 ** 3,
          load1m: 3.16,
        },
        {
          hostId: "i-07c3f88d1a009",
          hostName: "ip-10-0-22-17",
          operatingSystem: "linux",
          architecture: "amd64",
          environment: "production",
          agentVersion: "0.1.5",
          latestAgentVersion: "0.1.5",
          updateAvailable: false,
          lastSeen: isoMinsAgo(14),
          reporting: false,
          cpuUtilization: null,
          memoryUtilization: null,
          diskUsedBytes: null,
          diskTotalBytes: null,
          load1m: null,
        },
      ],
    },
  },
};

const incidentDetailData = {
  incident: {
    id: "inc_checkout_err",
    title: "High checkout error rate",
    severity: "critical" as const,
    status: "open" as const,
    sourceType: "alert" as const,
    sourceId: "alrt_checkout_err",
    sourceSnapshot: {
      ruleName: "High checkout error rate",
      comparator: "gt",
      threshold: 2,
      windowMinutes: 5,
    },
    lastObservedValue: 2.38,
    entityId: "app_orvo",
    entityName: "Cartlane",
    serviceName: "payments-service",
    openedAt: minsAgo(4),
    resolvedAt: null,
    dismissedAt: null,
    dismissedReason: null,
    dismissedReasonText: null,
  },
  events: [
    {
      id: "ievt_2",
      occurredAt: minsAgo(1),
      eventType: "alert.fired",
      metadata: { observedValue: 2.38 },
    },
    {
      id: "ievt_1",
      occurredAt: minsAgo(4),
      eventType: "incident.opened",
      metadata: { observedValue: 2.24 },
    },
  ],
  deliveries: [
    {
      id: "del_2",
      destinationName: "On-call email",
      eventType: "alert.opened",
      status: "succeeded" as const,
      createdAt: minsAgo(4),
      deliveredAt: minsAgo(4),
      lastAttemptAt: minsAgo(4),
    },
    {
      id: "del_1",
      destinationName: "#ops-alerts",
      eventType: "alert.opened",
      status: "succeeded" as const,
      createdAt: minsAgo(4),
      deliveredAt: minsAgo(4),
      lastAttemptAt: minsAgo(4),
    },
  ],
  recentDeployments: [
    {
      id: deploymentsList[0].id,
      version: deploymentsList[0].version,
      service: deploymentsList[0].service,
      environment: deploymentsList[0].environment,
      status: deploymentsList[0].status,
      author: deploymentsList[0].author,
      authorAvatarUrl: deploymentsList[0].authorAvatarUrl,
      deployedAt: deploymentsList[0].deployedAt,
    },
  ],
  matchedDeploymentService: true,
};

export {
  alertsData,
  dailyHeartbeatData,
  deploymentDetailData,
  deploymentsListData,
  FIXED_NOW_ISO,
  FIXED_NOW_MS,
  heartbeatDetailData,
  hostsData,
  incidentDetailData,
  metricsDetailData,
  metricsErrorRateData,
  metricsLayoutData,
  overviewData,
  slowTracesData,
};
