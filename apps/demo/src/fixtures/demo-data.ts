import type { DashboardPanel } from "@app/lib/dashboards/schema";
import {
  resolveTimeFilter,
  timeFilterPresets,
  type TimeFilter,
  type TimeFilterPreset,
} from "@app/lib/core/time-filter";
import type { DeploymentMarker } from "@app/lib/deployments/cluster-markers";
import type { MetricCatalogItem } from "@app/lib/metric-definitions";
import type { FilterBuilderAttribute } from "@app/routes/(dashboard)/a/[app_id]/_components/filter-builder";
import {
  resolveLogStateFromSearchParams,
  resolveLogVolumeBucketCount,
} from "@app/routes/(dashboard)/a/[app_id]/logs/state";
import type {
  ActiveLogFilter,
  LogRecord,
  LogSortBy,
  LogSortOrder,
  LogVolumeBucket,
} from "@app/routes/(dashboard)/a/[app_id]/logs/types";
import type { ServiceGraph } from "@app/routes/(dashboard)/a/[app_id]/service-map/types";
import type {
  ActiveFilter as ActiveTraceFilter,
  TraceSortBy,
  TraceSortOrder,
} from "@app/routes/(dashboard)/a/[app_id]/traces/types";
import cartlaneLogo from "@screenshots/assets/cartlane-logo.jpeg";
import { dashboards as screenshotDashboards } from "@screenshots/fixtures/dashboards";
import { spans as baseCheckoutSpans } from "@screenshots/fixtures/trace-fixture";
import { APP_ID } from "../stubs/app-state.svelte";
import { DEMO_NOW_ISO, DEMO_NOW_MS } from "../stubs/now";

// Deterministic pseudo-random fluctuation in [-1, 1] for realistic telemetry variance.
const telemetryJitter = (seed: number, index: number) => {
  let h = (seed * 2654435761 + index * 374761393) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const hashNoise = (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1;
  const harmonic =
    0.55 * Math.sin(index * 0.63 + seed) +
    0.3 * Math.cos(index * 1.47 - seed * 0.5);
  return 0.55 * hashNoise + 0.45 * harmonic;
};

const minsAgoDate = (minutes: number) => new Date(DEMO_NOW_MS - minutes * 60_000);
const minsAgoIso = (minutes: number) => minsAgoDate(minutes).toISOString();

// Connected Cartlane story timestamps:
// - v2.14.2 deployed 120m ago (healthy baseline: 0.42% error rate, 192ms p95)
// - v2.14.3 deployed 18m ago (release preceded the observed regression; causation is not established)
// - High checkout error rate incident opened 14m ago
// - Featured failed checkout trace `8f3a9c2e7b104d65a1f092bc4e836d70` occurred 12m ago with correlated logs
const FEATURED_TRACE_ID = "8f3a9c2e7b104d65a1f092bc4e836d70";
const DEPLOY_V2143_MINS_AGO = 18;
const CHECKOUT_FAILURE_MINS_AGO = 12;
const CHECKOUT_FAILURE_MS = DEMO_NOW_MS - CHECKOUT_FAILURE_MINS_AGO * 60_000;

const deploymentsList = [
  {
    id: "dep_v2_14_3",
    appId: APP_ID,
    service: "payments-service",
    environment: "production",
    version: "v2.14.3",
    commitSha: "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    commitMessage: "release: payments-service v2.14.3",
    repositoryUrl: null,
    commitUrl: null,
    author: "Alex Rivera",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: minsAgoDate(DEPLOY_V2143_MINS_AGO),
  },
  {
    id: "dep_v2_14_2",
    appId: APP_ID,
    service: "payments-service",
    environment: "production",
    version: "v2.14.2",
    commitSha: "4a10bc98d2f4e10987654321fedcba9876543210",
    commitMessage: "chore: upgrade stripe sdk and retry backoff jitter",
    repositoryUrl: null,
    commitUrl: null,
    author: "Maria Gomez",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: minsAgoDate(120),
  },
  {
    id: "dep_v1_9_0",
    appId: APP_ID,
    service: "inventory-service",
    environment: "production",
    version: "v1.9.0",
    commitSha: "77de01a2b3c4d5e6f708192a3b4c5d6e7f8091a2",
    commitMessage: "fix: skip stale reservation lock cleanup on read replicas",
    repositoryUrl: null,
    commitUrl: null,
    author: "Sam Chen",
    authorAvatarUrl: null,
    status: "failed" as const,
    deployedAt: minsAgoDate(300),
  },
  {
    id: "dep_v1_8_4",
    appId: APP_ID,
    service: "cart-service",
    environment: "production",
    version: "v1.8.4",
    commitSha: "3b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c",
    commitMessage: "perf: cache regional tax lookup per currency",
    repositoryUrl: null,
    commitUrl: null,
    author: "Jordan Lee",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: minsAgoDate(24 * 60),
  },
  {
    id: "dep_v3_2_1",
    appId: APP_ID,
    service: "shipping-service",
    environment: "staging",
    version: "v3.2.1",
    commitSha: "c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0",
    commitMessage: "feat: add carrier rate fallback for EU central routes",
    repositoryUrl: null,
    commitUrl: null,
    author: "Alex Rivera",
    authorAvatarUrl: null,
    status: "success" as const,
    deployedAt: minsAgoDate(48 * 60),
  },
];

const toMarker = (dep: (typeof deploymentsList)[number]): DeploymentMarker => ({
  id: dep.id,
  service: dep.service,
  environment: dep.environment,
  version: dep.version,
  commitMessage: dep.commitMessage,
  author: dep.author,
  authorAvatarUrl: dep.authorAvatarUrl,
  status: dep.status,
  deployedAt: dep.deployedAt,
});

const allMarkers = deploymentsList.map(toMarker);

const getMarkersForWindow = (startMs: number, endMs: number) =>
  allMarkers.filter((m) => {
    const t = m.deployedAt.getTime();
    return t >= startMs && t <= endMs;
  });

const OVERVIEW_MINUTES: Record<"30m" | "1h" | "4h" | "24h" | "7d", number> = {
  "30m": 30,
  "1h": 60,
  "4h": 240,
  "24h": 1440,
  "7d": 10080,
};

const HOME_MINUTES: Record<TimeFilterPreset, number> = {
  last_30_minutes: 30,
  last_hour: 60,
  today: Math.max(
    30,
    Math.ceil((DEMO_NOW_MS - new Date(DEMO_NOW_MS).setUTCHours(0, 0, 0, 0)) / 60_000),
  ),
  last_4_hours: 240,
  last_24_hours: 1440,
  last_3_days: 4320,
  last_7_days: 10_080,
  last_2_weeks: 20_160,
  last_month: 43_200,
};

const getHomePageData = (url: URL) => {
  const requested = timeFilterPresets.find(
    (preset) => preset === url.searchParams.get("preset"),
  );
  const preset = requested ?? "last_hour";
  const windowMins = HOME_MINUTES[preset];
  const bucketCount = windowMins > 60 ? 120 : 60;
  const stepMs = (windowMins * 60_000) / bucketCount;
  const startMs = DEMO_NOW_MS - windowMins * 60_000;
  const deployMs = deploymentsList[0]!.deployedAt.getTime();
  const tracesPerMinute = 128_410 / 60;
  const bucketTotal = Math.round((tracesPerMinute * stepMs) / 60_000);

  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const bucketStart = startMs + index * stepMs;
    const bucketEnd = bucketStart + stepMs;
    // Long ranges have buckets that straddle the release.
    const after = Math.min(1, Math.max(0, (bucketEnd - deployMs) / stepMs));
    const minsSinceDeploy = Math.max(0, bucketStart - deployMs) / 60_000;
    const burst = 0.0085 * Math.exp(-minsSinceDeploy / 7);
    const errorNoise = telemetryJitter(17, index);
    const latencyNoise = telemetryJitter(41, index);
    const healthy = Math.max(0.0012, 0.0042 + errorNoise * 0.0016);
    const regressed = Math.max(0.0145, 0.0226 + burst + errorNoise * 0.0048);
    const errorRate = healthy + (regressed - healthy) * after;
    const healthyP95 = Math.max(138, 192 + latencyNoise * 22);
    const regressedP95 = Math.max(295, 406 + burst * 7200 + latencyNoise * 46);
    return {
      startAtUtc: new Date(bucketStart).toISOString(),
      total: bucketTotal,
      errors: Math.round(bucketTotal * errorRate),
      errorRate,
      p95LatencyMs: Math.round(healthyP95 + (regressedP95 - healthyP95) * after),
    };
  });
  const total = bucketTotal * bucketCount;
  const errors = buckets.reduce((sum, bucket) => sum + bucket.errors, 0);
  // A release that covers little of the range moves its p95 less.
  const releaseShare = Math.min(1, (DEPLOY_V2143_MINS_AGO * 3.5) / windowMins);
  const scale = windowMins / 60;

  return {
    time: { kind: "preset" as const, preset },
    loadedAt: new Date(DEMO_NOW_MS),
    hasReceivedFirstSignal: true,
    ingestionKey: null,
    dashboards: screenshotDashboards.map(({ slug, name }) => ({
      id: slug,
      name,
    })),
    traceMetrics: {
      summary: {
        total,
        errorRate: errors / total,
        p95LatencyMs: Math.round(192 + (418 - 192) * releaseShare),
      },
      baselineSummary: { total, errorRate: 0.0042, p95LatencyMs: 192 },
      buckets,
    },
    deploymentMarkers: getMarkersForWindow(startMs, DEMO_NOW_MS),
    incidents: demoIncidents
      .filter(({ status }) => status === "open")
      .map((incident) => ({
        ...incident,
        metricName:
          alertsRules.find(({ id }) => id === incident.sourceId)?.metricName ??
          null,
      })),
    services: [
      { name: "payments-service", total: 42_180, errorRate: 0.0238, p95LatencyMs: 418 },
      { name: "checkout-api", total: 52_840, errorRate: 0.0092, p95LatencyMs: 284 },
      { name: "inventory-service", total: 33_390, errorRate: 0.0005, p95LatencyMs: 162 },
    ].map((service) => ({
      ...service,
      total: Math.round(service.total * scale),
    })),
  };
};

// Dashboards reuse @screenshots/fixtures/dashboards with live-anchored bucket timestamps.
const RANGE_MULTIPLIER: Record<string, number> = {
  last_30_minutes: 0.52,
  last_hour: 1,
  last_4_hours: 3.8,
  last_24_hours: 21.4,
  last_7_days: 142,
};

const RANGE_DURATION_MS: Record<string, number> = {
  last_30_minutes: 30 * 60_000,
  last_hour: 60 * 60_000,
  last_4_hours: 4 * 3600_000,
  last_24_hours: 24 * 3600_000,
  last_7_days: 7 * 24 * 3600_000,
};

const getDashboardsListPageData = () => ({
  appId: APP_ID,
  dashboards: screenshotDashboards.map((d, idx) => ({
    id: d.slug,
    name: d.name,
    description:
      d.slug === "api-monitoring"
        ? "Checkout, payment, and storefront HTTP endpoints"
        : d.slug === "error-monitoring"
          ? "Log error bursts and service breakdown across production"
          : d.slug === "infrastructure-monitoring"
            ? "Host CPU, memory, disk, and network utilization"
            : "Model latency, request volume, and token usage",
    pinned: true,
    updatedAt: minsAgoDate(12 + idx * 45),
  })),
});

const getDashboardDetailPageData = (dashboardId: string) => {
  const found =
    screenshotDashboards.find((d) => d.slug === dashboardId) ??
    screenshotDashboards[0]!;
  return {
    appId: APP_ID,
    dashboards: screenshotDashboards.map((d) => ({
      id: d.slug,
      name: d.name,
      pinned: true,
    })),
    dashboard: {
      id: found.slug,
      name: found.name,
      description: "",
      timeRange: "last_hour" as const,
      isDraft: false,
      revision: 1,
      panels: found.fixtures.map((f) => structuredClone(f.panel)),
    },
  };
};

const PANEL_MATCH_KEYS = [
  "source",
  "measure",
  "aggregation",
  "metricName",
  "metricState",
  "groupBy",
  "traceScope",
  "visualization",
] as const;

const queryDashboardPanelData = (input: {
  panel: DashboardPanel;
  timeRange: string;
}) => {
  const allFixtures = screenshotDashboards.flatMap((d) => d.fixtures);
  const match = allFixtures.find((f) =>
    PANEL_MATCH_KEYS.every((k) => f.panel[k] === input.panel[k]),
  );
  if (!match) {
    return {
      success: true as const,
      data: {
        series: [],
        logs: [],
        unit: "",
        total: 0,
        seriesCount: 0,
        queriedAt: DEMO_NOW_ISO,
        startAt: minsAgoIso(60),
        endAt: DEMO_NOW_ISO,
      },
    };
  }

  const mult = RANGE_MULTIPLIER[input.timeRange] ?? 1;
  const durationMs = RANGE_DURATION_MS[input.timeRange] ?? 3600_000;
  const startMs = DEMO_NOW_MS - durationMs;
  const isRateOrGauge =
    match.data.unit === "%" ||
    match.data.unit === "ms" ||
    match.data.unit === "bytes/s" ||
    input.panel.metricName === "system.host.count";
  const factor = isRateOrGauge ? 1 : mult;

  const series = match.data.series.map((s) => {
    const bucketLen = s.buckets.length;
    const step = bucketLen > 1 ? durationMs / (bucketLen - 1) : durationMs;
    return {
      ...s,
      value:
        s.value === null
          ? null
          : isRateOrGauge
            ? s.value
            : Math.round(s.value * factor),
      previousValue:
        s.previousValue === null
          ? null
          : isRateOrGauge
            ? s.previousValue
            : Math.round(s.previousValue * factor),
      buckets: s.buckets.map((b, idx) => ({
        time: new Date(startMs + idx * step).toISOString(),
        value:
          b.value === null
            ? null
            : isRateOrGauge
              ? b.value
              : Math.round(b.value * factor),
      })),
    };
  });

  const logs = match.data.logs.map((log, idx) => ({
    ...log,
    time: minsAgoIso(CHECKOUT_FAILURE_MINS_AGO + idx * 2),
  }));

  return {
    success: true as const,
    data: {
      ...match.data,
      series,
      logs,
      total: isRateOrGauge
        ? match.data.total
        : Math.round(match.data.total * factor),
      queriedAt: DEMO_NOW_ISO,
      startAt: new Date(startMs).toISOString(),
      endAt: DEMO_NOW_ISO,
    },
  };
};

// Deployments list + genuine filter support + before/after comparison windows
const parseOptionalTimeFilter = (searchParams: URLSearchParams): TimeFilter | undefined => {
  const start = searchParams.get("start");
  const end = searchParams.get("end");
  const preset = searchParams.get("preset");
  if (start && end && !Number.isNaN(Date.parse(start)) && !Number.isNaN(Date.parse(end))) {
    return { kind: "range", start, end };
  }
  if (preset && timeFilterPresets.includes(preset as TimeFilterPreset)) {
    return { kind: "preset", preset: preset as TimeFilterPreset };
  }
  return undefined;
};

const getDeploymentsPageData = (url: URL) => {
  const service = url.searchParams.get("service") ?? "";
  const environment = url.searchParams.get("environment") ?? "";
  const statusParam = url.searchParams.get("status") ?? "all";
  const status = (
    ["all", "success", "failed", "in_progress", "rolled_back"].includes(statusParam)
      ? statusParam
      : "all"
  ) as "all" | "success" | "failed" | "in_progress" | "rolled_back";
  const time = parseOptionalTimeFilter(url.searchParams);
  const resolvedRange = time ? resolveTimeFilter(time) : null;

  const matchingHeader = deploymentsList.filter((d) => {
    if (service && d.service !== service) return false;
    if (environment && d.environment !== environment) return false;
    if (resolvedRange) {
      const ts = d.deployedAt.getTime();
      if (ts < resolvedRange.start.getTime() || ts > resolvedRange.end.getTime()) {
        return false;
      }
    }
    return true;
  });

  const statusCounts = {
    all: matchingHeader.length,
    success: matchingHeader.filter((d) => d.status === "success").length,
    failed: matchingHeader.filter((d) => d.status === "failed").length,
    in_progress: matchingHeader.filter((d) => d.status === "in_progress").length,
    rolled_back: matchingHeader.filter((d) => d.status === "rolled_back").length,
  };

  const filtered =
    status === "all"
      ? matchingHeader
      : matchingHeader.filter((d) => d.status === status);

  return {
    deployments: filtered,
    total: filtered.length,
    page: 1,
    pageSize: 15,
    totalPages: 1,
    statusCounts,
    facets: {
      services: [
        "payments-service",
        "inventory-service",
        "cart-service",
        "shipping-service",
      ],
      environments: ["production", "staging"],
    },
    filters: {
      service,
      environment,
      status,
      time,
    },
  };
};

const WINDOW_SECONDS: Record<"15m" | "30m" | "1h" | "6h" | "24h", number> = {
  "15m": 900,
  "30m": 1800,
  "1h": 3600,
  "6h": 21600,
  "24h": 86400,
};

const makeComparisonSeries = (
  anchorMs: number,
  effectiveSeconds: number,
  beforeBase: number,
  afterBase: number,
  jitter: number,
  seed = 23,
) => {
  const halfBuckets = 20;
  const stepMs = (effectiveSeconds * 1000) / halfBuckets;
  return Array.from({ length: halfBuckets * 2 }, (_, index) => {
    const startMs = anchorMs - (halfBuckets - index) * stepMs;
    const isAfter = index >= halfBuckets;
    const afterStep = index - halfBuckets;
    const transient =
      isAfter && afterBase > beforeBase * 1.25
        ? (afterBase - beforeBase) * 0.24 * Math.exp(-afterStep / 5.5)
        : 0;
    const noise = telemetryJitter(seed, index) * jitter * 2.4;
    return {
      startAtUtc: new Date(startMs).toISOString(),
      value: Number(
        Math.max(0, (isAfter ? afterBase : beforeBase) + transient + noise).toFixed(3),
      ),
      points: 305 + Math.round((telemetryJitter(seed + 7, index) + 1) * 28),
    };
  });
};

const queryDeploymentComparison = (
  id: string,
  window: "15m" | "30m" | "1h" | "6h" | "24h" = "15m",
) => {
  const dep = deploymentsList.find((d) => d.id === id) ?? deploymentsList[0]!;
  const requestedSeconds = WINDOW_SECONDS[window] ?? 900;
  const elapsedSeconds = Math.max(
    300,
    Math.floor((DEMO_NOW_MS - dep.deployedAt.getTime()) / 1000),
  );
  const effectiveSeconds = Math.min(requestedSeconds, elapsedSeconds);
  const isPartialWindow = effectiveSeconds < requestedSeconds;
  const anchorMs = dep.deployedAt.getTime();
  const isRegressionDeploy = dep.id === "dep_v2_14_3";

  const errBefore = isRegressionDeploy ? 0.42 : 0.38;
  const errAfter = isRegressionDeploy ? 2.38 : dep.status === "failed" ? 1.12 : 0.36;
  const latBefore = isRegressionDeploy ? 192 : 164;
  const latAfter = isRegressionDeploy ? 418 : dep.status === "failed" ? 248 : 158;
  const thrBefore = isRegressionDeploy ? 442 : 310;
  const thrAfter = isRegressionDeploy ? 428 : 316;

  const mins = effectiveSeconds / 60;

  return {
    window,
    matchedEnvironment: true,
    isPartialWindow,
    requestedWindowSeconds: requestedSeconds,
    effectiveWindowSeconds: effectiveSeconds,
    beforeStartAtUtc: new Date(anchorMs - effectiveSeconds * 1000).toISOString(),
    beforeEndAtUtc: dep.deployedAt.toISOString(),
    afterStartAtUtc: dep.deployedAt.toISOString(),
    afterEndAtUtc: new Date(anchorMs + effectiveSeconds * 1000).toISOString(),
    beforePoints: Math.round(thrBefore * mins),
    afterPoints: Math.round(thrAfter * mins),
    explore: {
      endAtUtc: DEMO_NOW_ISO,
      logVersionFilter: {
        attribute: "resource.service.version",
        value: dep.version,
      },
      traceVersionFilter: {
        attribute: "resource.service.version",
        value: dep.version,
      },
    },
    errorRate: {
      before: errBefore,
      after: errAfter,
      series: makeComparisonSeries(anchorMs, effectiveSeconds, errBefore, errAfter, 0.14, 19),
    },
    latencyMs: {
      p95Before: latBefore,
      p95After: latAfter,
      p50Before: Math.round(latBefore * 0.24),
      p50After: Math.round(latAfter * 0.24),
      series: makeComparisonSeries(anchorMs, effectiveSeconds, latBefore, latAfter, 18, 37),
    },
    throughputPerMin: {
      before: thrBefore,
      after: thrAfter,
      series: makeComparisonSeries(anchorMs, effectiveSeconds, thrBefore, thrAfter, 12, 53),
    },
    markers: [toMarker(dep)],
  };
};

const getDeploymentDetailPageData = (deploymentId: string, url: URL) => {
  const dep =
    deploymentsList.find((d) => d.id === deploymentId) ?? deploymentsList[0]!;
  const rawWindow = url.searchParams.get("window");
  const window: "15m" | "30m" | "1h" | "6h" | "24h" =
    rawWindow && rawWindow in WINDOW_SECONDS
      ? (rawWindow as keyof typeof WINDOW_SECONDS)
      : "15m";

  return {
    deployment: dep,
    relatedIncidents:
      dep.id === "dep_v2_14_3"
        ? [
            {
              id: "inc_checkout_err",
              title: "High checkout error rate",
              status: "open" as const,
              severity: "critical" as const,
              serviceName: "payments-service",
              openedAt: minsAgoDate(14),
            },
          ]
        : [],
    window,
    comparisonError: null,
    comparison: queryDeploymentComparison(dep.id, window),
  };
};

// Traces & waterfall detail
type DemoTraceRow = {
  id: string;
  name: string;
  display_name: string;
  start_time: string;
  duration_ns: number;
  span_count: number;
  error_count: number;
  service_names: string[];
  environment: string;
  version: string;
  commit_sha: string;
};

const demoTraces: DemoTraceRow[] = [
  {
    id: FEATURED_TRACE_ID,
    name: "POST /v1/checkout",
    display_name: "POST /v1/checkout",
    start_time: new Date(CHECKOUT_FAILURE_MS).toISOString(),
    duration_ns: 1_842_000_000,
    span_count: baseCheckoutSpans.length,
    error_count: 4,
    service_names: [
      "checkout-api",
      "payments-service",
      "inventory-service",
      "cart-service",
      "shipping-service",
    ],
    environment: "production",
    version: "v2.14.3",
    commit_sha: deploymentsList[0]!.commitSha,
  },
  {
    id: "tr_payments_confirm_timeout_2",
    name: "POST /v1/payments/confirm",
    display_name: "POST /v1/payments/confirm",
    start_time: minsAgoIso(7),
    duration_ns: 1_828_000_000,
    span_count: 6,
    error_count: 2,
    service_names: ["payments-service"],
    environment: "production",
    version: "v2.14.3",
    commit_sha: deploymentsList[0]!.commitSha,
  },
  {
    id: "tr_checkout_slow_ok_v2143",
    name: "POST /v1/checkout",
    display_name: "POST /v1/checkout",
    start_time: minsAgoIso(4),
    duration_ns: 942_000_000,
    span_count: 22,
    error_count: 0,
    service_names: ["checkout-api", "payments-service", "inventory-service"],
    environment: "production",
    version: "v2.14.3",
    commit_sha: deploymentsList[0]!.commitSha,
  },
  {
    id: "tr_orders_get_v2143",
    name: "GET /v1/orders/:id",
    display_name: "GET /v1/orders/:id",
    start_time: minsAgoIso(9),
    duration_ns: 148_000_000,
    span_count: 7,
    error_count: 0,
    service_names: ["checkout-api", "payments-service"],
    environment: "production",
    version: "v2.14.3",
    commit_sha: deploymentsList[0]!.commitSha,
  },
  {
    id: "tr_checkout_healthy_v2142_1",
    name: "POST /v1/checkout",
    display_name: "POST /v1/checkout",
    start_time: minsAgoIso(28),
    duration_ns: 184_000_000,
    span_count: 23,
    error_count: 0,
    service_names: [
      "checkout-api",
      "payments-service",
      "inventory-service",
      "cart-service",
    ],
    environment: "production",
    version: "v2.14.2",
    commit_sha: deploymentsList[1]!.commitSha,
  },
  {
    id: "tr_payments_healthy_v2142_2",
    name: "POST /v1/payments/confirm",
    display_name: "POST /v1/payments/confirm",
    start_time: minsAgoIso(42),
    duration_ns: 112_000_000,
    span_count: 6,
    error_count: 0,
    service_names: ["payments-service"],
    environment: "production",
    version: "v2.14.2",
    commit_sha: deploymentsList[1]!.commitSha,
  },
  {
    id: "tr_inventory_reserve_v190",
    name: "POST /v1/inventory/reserve",
    display_name: "POST /v1/inventory/reserve",
    start_time: minsAgoIso(55),
    duration_ns: 162_000_000,
    span_count: 5,
    error_count: 0,
    service_names: ["inventory-service"],
    environment: "production",
    version: "v1.9.0",
    commit_sha: deploymentsList[2]!.commitSha,
  },
  {
    id: "tr_shipping_staging_v321",
    name: "POST /rates",
    display_name: "POST /rates",
    start_time: minsAgoIso(75),
    duration_ns: 94_000_000,
    span_count: 4,
    error_count: 0,
    service_names: ["shipping-service"],
    environment: "staging",
    version: "v3.2.1",
    commit_sha: deploymentsList[4]!.commitSha,
  },
];

for (const [index, trace] of demoTraces.entries()) {
  if (index > 0) trace.id = `b73d9a2e415f4068${index.toString(16).padStart(16, "0")}`;
}

// Bounded retained sample, not an exhaustive traffic ledger. Errors are retained
// more densely so visitors can investigate without creating 6,420 request objects.
for (let index = 0; index < 160; index += 1) {
  const after = index < 80;
  const failed = after && index % 5 === 0;
  const minutes = after ? 3.3 + index * 0.18 : 19 + (index - 80) * 0.48;
  const route = index % 3 === 0 ? "POST /v1/payments/confirm" : index % 3 === 1 ? "POST /v1/checkout" : "GET /v1/orders/:id";
  demoTraces.push({
    id: `a47e92b8c3154d60${(index + 1).toString(16).padStart(16, "0")}`,
    name: route, display_name: route,
    start_time: new Date(DEMO_NOW_MS - minutes * 60_000 - (index * 137) % 900).toISOString(),
    duration_ns: (failed ? 1823 + index % 17 : after ? 126 + (index * 31) % 370 : 78 + (index * 17) % 130) * 1_000_000,
    span_count: 3, error_count: failed ? 3 : 0,
    service_names: route.includes("payments") ? ["payments-service"] : ["checkout-api", "payments-service"],
    environment: "production", version: after ? "v2.14.3" : "v2.14.2",
    commit_sha: deploymentsList[after ? 0 : 1]!.commitSha,
  });
}
// The eight handpicked requests use the same three-span detail contract except
// the featured, real 28-span waterfall.
for (const trace of demoTraces) {
  if (trace.id === FEATURED_TRACE_ID) continue;
  trace.span_count = 3;
  trace.error_count = trace.error_count ? 3 : 0;
}

const traceFilterAttributes: FilterBuilderAttribute[] = [
  {
    key: "service.name",
    label: "Service",
    source: "Resource",
    type: "string",
    availableOperators: ["eq", "neq", "contains", "not_contains", "in", "not_in"],
  },
  {
    key: "resource.service.version",
    label: "Service version",
    source: "Resource",
    type: "string",
    availableOperators: ["eq", "neq", "contains", "in", "not_in"],
  },
  {
    key: "deployment.environment",
    label: "Environment",
    source: "Resource",
    type: "string",
    availableOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    key: "trace.status",
    label: "Status",
    source: "Trace",
    type: "string",
    availableOperators: ["eq", "neq"],
  },
  {
    key: "trace.name",
    label: "Operation",
    source: "Trace",
    type: "string",
    availableOperators: ["eq", "neq", "contains", "not_contains"],
  },
  {
    key: "trace.id",
    label: "Trace ID",
    source: "Trace",
    type: "string",
    availableOperators: ["eq", "contains"],
  },
];

const matchStringOp = (candidates: string[], operator: string, rawValue: string) => {
  const needle = rawValue.toLowerCase();
  const lowered = candidates.map((c) => c.toLowerCase());
  switch (operator) {
    case "eq":
      return lowered.some((c) => c === needle);
    case "neq":
      return lowered.every((c) => c !== needle);
    case "contains":
      return lowered.some((c) => c.includes(needle));
    case "not_contains":
      return lowered.every((c) => !c.includes(needle));
    case "in": {
      const parts = needle.split("|").map((p) => p.trim());
      return lowered.some((c) => parts.includes(c));
    }
    case "not_in": {
      const parts = needle.split("|").map((p) => p.trim());
      return lowered.every((c) => !parts.includes(c));
    }
    default:
      return true;
  }
};

const getTraceAttributeValues = (row: DemoTraceRow, attribute: string): string[] => {
  switch (attribute) {
    case "service.name":
    case "service":
      return row.service_names;
    case "deployment.environment":
    case "environment":
      return [row.environment];
    case "resource.service.version":
    case "service.version":
      return [row.version, row.commit_sha];
    case "trace.status":
    case "status":
      return [row.error_count > 0 ? "error" : "ok"];
    case "trace.name":
    case "name":
      return [row.name];
    case "trace.id":
    case "trace_id":
      return [row.id];
    case "dependency.name":
      return row.id === FEATURED_TRACE_ID || row.service_names.includes("payments-service")
        ? ["postgres", "api.stripe.com"]
        : ["postgres", "redis"];
    default:
      return [];
  }
};

const filterAndSortTraces = (input: {
  time: TimeFilter;
  conditions: ActiveTraceFilter[];
  sortBy: TraceSortBy;
  sortOrder: TraceSortOrder;
}) => {
  const { start, end } = resolveTimeFilter(input.time);
  const startMs = start.getTime();
  const endMs = end.getTime();

  return demoTraces
    .filter((row) => {
      const ts = Date.parse(row.start_time);
      if (ts < startMs || ts > endMs) return false;
      return input.conditions.every((cond) => {
        if (cond.attribute === "trace.duration") {
          const ms = row.duration_ns / 1_000_000;
          const target = Number(cond.value);
          if (Number.isNaN(target)) return true;
          if (cond.operator === "gt") return ms > target;
          if (cond.operator === "gte") return ms >= target;
          if (cond.operator === "lt") return ms < target;
          if (cond.operator === "lte") return ms <= target;
        }
        const vals = getTraceAttributeValues(row, cond.attribute);
        return vals.length === 0 ? false : matchStringOp(vals, cond.operator, cond.value);
      });
    })
    .sort((a, b) => {
      const dir = input.sortOrder === "asc" ? 1 : -1;
      switch (input.sortBy) {
        case "duration":
          return dir * (a.duration_ns - b.duration_ns);
        case "span_count":
          return dir * (a.span_count - b.span_count);
        case "trace_name":
          return dir * a.name.localeCompare(b.name);
        default:
          return dir * a.start_time.localeCompare(b.start_time);
      }
    });
};

const parseTraceFiltersFromUrl = (searchParams: URLSearchParams): ActiveTraceFilter[] =>
  searchParams
    .getAll("filter")
    .map((raw) => {
      try {
        const parsed = JSON.parse(raw) as ActiveTraceFilter;
        return parsed?.attribute && parsed?.operator && typeof parsed?.value === "string"
          ? parsed
          : null;
      } catch {
        return null;
      }
    })
    .filter((item): item is ActiveTraceFilter => item !== null);

const getTracesPageData = (url: URL) => {
  const sp = url.searchParams;
  const time =
    parseOptionalTimeFilter(sp) ?? ({ kind: "preset", preset: "last_hour" } as const);
  const rawSort = sp.get("sort");
  const sortBy: TraceSortBy =
    rawSort && ["start_time", "duration", "span_count", "trace_name"].includes(rawSort)
      ? (rawSort as TraceSortBy)
      : "start_time";
  const sortOrder: TraceSortOrder = sp.get("order") === "asc" ? "asc" : "desc";
  const activeFilters = parseTraceFiltersFromUrl(sp);
  const traces = filterAndSortTraces({
    time,
    conditions: activeFilters,
    sortBy,
    sortOrder,
  });

  return {
    live: false,
    time,
    sortBy,
    sortOrder,
    filters: { activeFilters },
    traces,
    nextCursor: null,
    filterAttributes: traceFilterAttributes,
  };
};

const queryTraceSuggestions = ({
  attribute,
  query = "",
}: {
  attribute: string;
  query?: string;
}) => {
  const counts = new Map<string, number>();
  for (const row of demoTraces) {
    for (const val of getTraceAttributeValues(row, attribute)) {
      if (attribute === "resource.service.version" && val.length > 16) continue;
      if (val.toLowerCase().includes(query.toLowerCase())) {
        counts.set(val, (counts.get(val) ?? 0) + 1);
      }
    }
  }
  return {
    success: true as const,
    data: {
      values: [...counts.entries()].map(([value, count]) => ({ value, count })),
    },
  };
};

const buildCorrelatedLogHref = (traceId: string, logId?: string) => {
  const params = new URLSearchParams();
  const trace = demoTraces.find((row) => row.id === traceId);
  const start = trace ? Date.parse(trace.start_time) : CHECKOUT_FAILURE_MS;
  params.set("start", new Date(start - 250).toISOString());
  params.set("end", new Date(start + (trace?.duration_ns ?? 1_842_000_000) / 1_000_000 + 250).toISOString());
  params.set("order", "asc");
  params.append(
    "filter",
    JSON.stringify({ attribute: "trace_id", operator: "eq", value: traceId }),
  );
  if (logId) params.set("log", logId);
  return `/a/${APP_ID}/logs?${params.toString()}`;
};

const originalTraceBaseMs = Date.parse(baseCheckoutSpans[0]!.start_time);

const getTraceDetailPageData = (traceId: string) => {
  if (traceId === FEATURED_TRACE_ID) {
    const spans = baseCheckoutSpans.map((s) => {
      const offsetMs = Date.parse(s.start_time) - originalTraceBaseMs;
      const durMs = Math.round(s.duration_ns / 1_000_000);
      const startIso = new Date(CHECKOUT_FAILURE_MS + offsetMs).toISOString();
      const endIso = new Date(CHECKOUT_FAILURE_MS + offsetMs + durMs).toISOString();
      const service = ["inventory", "stock", "stock-connect", "stock-update", "stock-commit", "rollback"].includes(s.span_id)
        ? "inventory-service" : s.span_id.startsWith("cart") ? "cart-service"
        : s.span_id.startsWith("shipping") ? "shipping-service" : s.service_name;
      const isPayments = service === "payments-service";
      const extraSpanAttrs: Record<string, string> = { ...s.span_attributes };
      if (s.span_id === "pool" || s.span_id === "payment") {
        extraSpanAttrs["db.pool.active"] = "20";
        extraSpanAttrs["db.pool.idle"] = "0";
        extraSpanAttrs["db.pool.wait_ms"] = "1800";
      } else if (s.span_id === "request" || s.span_id === "checkout") {
        extraSpanAttrs["http.route"] = "/v1/checkout";
        extraSpanAttrs["http.response.status_code"] = "500";
      }
      return {
        ...s,
        trace_id: traceId,
        service_name: service,
        start_time: startIso,
        end_time: endIso,
        deployment_environment: "production",
        scope_version: isPayments ? "3.10.1" : "1.8.4",
        span_attributes: extraSpanAttrs,
        resource_attributes: {
          ...s.resource_attributes,
          "service.name": service,
          "service.version": isPayments || service === "checkout-api" ? "v2.14.3" : service === "inventory-service" ? "v1.9.0" : service === "cart-service" ? "v1.8.4" : "v3.2.1",
          "deployment.environment.name": "production",
          "cloud.region": "eu-central-1",
        },
        events_json: "[]",
        links_json: "[]",
      };
    });
    return { spans };
  }

  const summary = demoTraces.find((t) => t.id === traceId);
  if (!summary) return { spans: [] };

  const startMs = Date.parse(summary.start_time);
  const durMs = Math.round(summary.duration_ns / 1_000_000);
  const isErr = summary.error_count > 0;
  const dependency = summary.service_names.includes("payments-service") ? "payments-service" : summary.service_names[0]!;
  const root = {
        span_id: `${summary.id}_root`,
        parent_span_id: "",
        trace_id: summary.id,
        name: summary.name,
        service_name: summary.service_names[0] ?? "checkout-api",
        kind: 2,
        start_time: new Date(startMs).toISOString(),
        end_time: new Date(startMs + durMs).toISOString(),
        duration_ns: summary.duration_ns,
        status_code: isErr ? 2 : 1,
        status_message: isErr ? "PoolAcquireTimeout" : "",
        deployment_environment: summary.environment,
        scope_name: "cartlane",
        scope_version: summary.version,
        span_attributes: isErr
          ? {
              "db.system.name": "postgresql",
              "db.pool.active": "20",
              "db.pool.idle": "0",
            }
          : { "http.response.status_code": "200" },
        resource_attributes: {
          "service.name": summary.service_names[0] ?? "checkout-api",
          "service.version": summary.version,
          "deployment.environment.name": summary.environment,
        },
        scope_attributes: {},
        events_json: "[]",
        links_json: "[]",
      };
  return { spans: [root, {
    ...root, span_id: `${summary.id}_payment`, parent_span_id: root.span_id,
    name: dependency === "payments-service" ? "payments.confirm" : `${dependency}.handle`, service_name: dependency, kind: 1,
    resource_attributes: { ...root.resource_attributes, "service.name": dependency },
    start_time: new Date(startMs + 8).toISOString(),
    end_time: new Date(startMs + durMs - 4).toISOString(),
    duration_ns: (durMs - 12) * 1_000_000,
  }, {
    ...root, span_id: `${summary.id}_db`, parent_span_id: `${summary.id}_payment`,
    name: isErr ? "postgres.pool.acquire" : dependency === "payments-service" ? "SELECT payment_intents" : dependency === "inventory-service" ? "SELECT inventory" : "rates.cache.get", service_name: dependency, kind: 3,
    resource_attributes: { ...root.resource_attributes, "service.name": dependency },
    start_time: new Date(startMs + 12).toISOString(),
    end_time: new Date(startMs + durMs - 8).toISOString(),
    duration_ns: (durMs - 20) * 1_000_000,
  }] };

};

// Each record belongs to a retained trace and occurs inside its waterfall.
const demoLogs: LogRecord[] = demoTraces.flatMap((trace, traceIndex) => {
  const failed = trace.error_count > 0;
  const featured = traceIndex === 0;
  const duration = trace.duration_ns / 1_000_000;
  const dependency = trace.service_names.includes("payments-service") ? "payments-service" : trace.service_names[0]!;
  const events = featured ? [
    [0, "checkout-api", "INFO", "POST /v1/checkout started", "request"],
    [956, "cart-service", "DEBUG", "Loaded 3 line items; cart total EUR 124.90", "cart"],
    [972, "inventory-service", "INFO", "Reserved stock for 3 line items", "inventory"],
    [1134, "shipping-service", "INFO", "Carrier quotes ready: 3 options for EU delivery", "shipping"],
    [1720, "payments-service", "WARN", "PostgreSQL pool saturated: 20 active connections, 0 idle", "pool"],
    [1820, "payments-service", "ERROR", "PostgreSQL connection acquisition timed out after 1800 ms", "pool"],
    [1838, "inventory-service", "INFO", "Released inventory reservation after payment failure", "rollback"],
    [1842, "checkout-api", "ERROR", "POST /v1/checkout returned HTTP 500: payment confirmation timed out", "request"],
  ] : [
    [0, trace.service_names[0]!, "INFO", `${trace.name} started`, `${trace.id}_root`],
    [12, dependency, "DEBUG", `Request lookup; release ${trace.version}`, `${trace.id}_db`],
    [duration - 8, dependency, failed ? "ERROR" : "INFO", failed ? `PoolAcquireTimeout: waited ${duration - 20} ms; 20 active, 0 idle` : `Request lookup completed in ${duration - 20} ms`, `${trace.id}_db`],
    [duration, trace.service_names[0]!, failed ? "ERROR" : "INFO", `${trace.name} returned HTTP ${failed ? 500 : 200} in ${duration} ms`, `${trace.id}_root`],
  ];
  return events.map(([offset, service, severity, body, spanId], eventIndex) => {
    const timestamp = new Date(Date.parse(trace.start_time) + Number(offset)).toISOString();
    const version = service === "inventory-service" ? "v1.9.0" : service === "cart-service" ? "v1.8.4" : service === "shipping-service" ? "v3.2.1" : trace.version;
    return {
      id: featured ? (eventIndex === 5 ? "cartlane-003" : `checkout-event-${eventIndex}`) : `request-${traceIndex}-event-${eventIndex}`,
      timestamp, observed_timestamp: timestamp,
      severity_number: { DEBUG: 5, INFO: 9, WARN: 13, ERROR: 17 }[String(severity)] ?? 9,
      severity_text: String(severity), body: String(body), trace_id: trace.id, span_id: String(spanId), trace_flags: 1,
      resource_attributes: { "service.name": String(service), "service.version": version, "deployment.environment.name": trace.environment, "cloud.region": "eu-central-1" },
      resource_schema_url: "", scope_name: service === "payments-service" ? "pg-pool" : "cartlane", scope_version: version,
      scope_attributes: {}, scope_schema_url: "",
      log_attributes: severity === "ERROR" && service === "payments-service" ? {
        "event.name": "db.pool.timeout", "error.type": "PoolAcquireTimeout", "db.system.name": "postgresql", "db.pool.active": "20", "db.pool.idle": "0", "db.pool.wait_ms": String(featured ? 1800 : duration - 20),
      } : { "event.name": featured ? ["request.started", "cart.loaded", "inventory.reserved", "shipping.quoted", "db.pool.saturated", "db.pool.timeout", "inventory.released", "checkout.failed"][eventIndex]! : eventIndex === 0 ? "request.started" : severity === "ERROR" ? "request.failed" : severity === "DEBUG" ? "request.lookup" : "request.completed" },
      service_name: String(service), deployment_environment: trace.environment,
    };
  });
});

const logFilterAttributes: FilterBuilderAttribute[] = [
  {
    key: "service",
    label: "Service",
    source: "Log",
    type: "string",
    availableOperators: ["eq", "neq", "contains", "not_contains", "in", "not_in"],
  },
  {
    key: "resource.service.version",
    label: "Service version",
    source: "Resource",
    type: "string",
    availableOperators: ["eq", "neq", "contains", "in", "not_in"],
  },
  {
    key: "severity_text",
    label: "Severity",
    source: "Log",
    type: "string",
    availableOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    key: "environment",
    label: "Environment",
    source: "Log",
    type: "string",
    availableOperators: ["eq", "neq", "in", "not_in"],
  },
  {
    key: "trace_id",
    label: "Trace ID",
    source: "Log",
    type: "string",
    availableOperators: ["eq", "neq", "contains"],
  },
  {
    key: "body",
    label: "Message",
    source: "Log",
    type: "string",
    availableOperators: ["eq", "neq", "contains", "not_contains"],
  },
];

const getLogAttributeValues = (row: LogRecord, attribute: string): string[] => {
  switch (attribute) {
    case "service":
    case "service_name":
    case "service.name":
      return [row.service_name];
    case "environment":
    case "deployment_environment":
    case "deployment.environment":
      return [row.deployment_environment];
    case "resource.service.version":
    case "service.version": {
      const v = row.resource_attributes["service.version"] ?? "";
      return v === "v2.14.3"
        ? [v, deploymentsList[0]!.commitSha]
        : v === "v2.14.2"
          ? [v, deploymentsList[1]!.commitSha]
          : [v];
    }
    case "severity":
    case "severity_text":
      return [row.severity_text];
    case "trace_id":
    case "trace.id":
      return row.trace_id ? [row.trace_id] : [];
    case "span_id":
      return row.span_id ? [row.span_id] : [];
    case "body":
    case "message":
      return [row.body];
    default: {
      if (attribute.startsWith("resource.")) {
        const key = attribute.slice("resource.".length);
        const val = row.resource_attributes[key];
        return val ? [val] : [];
      }
      const val = row.log_attributes[attribute] ?? row.resource_attributes[attribute];
      return val ? [val] : [];
    }
  }
};

const filterAndSortLogs = (input: {
  time: TimeFilter;
  activeFilters: ActiveLogFilter[];
  sortBy: LogSortBy;
  sortOrder: LogSortOrder;
}) => {
  const { start, end } = resolveTimeFilter(input.time);
  const startMs = start.getTime();
  const endMs = end.getTime();

  return demoLogs
    .filter((row) => {
      const ts = Date.parse(row.timestamp);
      if (ts < startMs || ts > endMs) return false;
      return input.activeFilters.every((f) => {
        const vals = getLogAttributeValues(row, f.attribute);
        return vals.length === 0 ? false : matchStringOp(vals, f.operator, f.value);
      });
    })
    .sort((a, b) => {
      const dir = input.sortOrder === "asc" ? 1 : -1;
      switch (input.sortBy) {
        case "service":
          return dir * a.service_name.localeCompare(b.service_name);
        case "severity":
          return dir * (a.severity_number - b.severity_number);
        default:
          return dir * a.timestamp.localeCompare(b.timestamp);
      }
    });
};

const computeLogVolumeBuckets = (
  matchingLogs: LogRecord[],
  start: Date,
  end: Date,
): LogVolumeBucket[] => {
  const count = resolveLogVolumeBucketCount(start, end);
  const startMs = start.getTime();
  const spanMs = Math.max(end.getTime() - startMs, 1);
  const stepMs = spanMs / count;

  const buckets: LogVolumeBucket[] = Array.from({ length: count }, (_, idx) => ({
    startAtUtc: new Date(startMs + idx * stepMs).toISOString(),
    endAtUtc: new Date(startMs + (idx + 1) * stepMs).toISOString(),
    fatal: 0,
    error: 0,
    warn: 0,
    info: 0,
    debug: 0,
    trace: 0,
    total: 0,
  }));

  for (const row of matchingLogs) {
    const idx = Math.min(
      count - 1,
      Math.max(0, Math.floor((Date.parse(row.timestamp) - startMs) / stepMs)),
    );
    const bucket = buckets[idx]!;
    if (row.severity_text === "ERROR") bucket.error += 1;
    else if (row.severity_text === "WARN") bucket.warn += 1;
    else if (row.severity_text === "DEBUG") bucket.debug += 1;
    else bucket.info += 1;
    bucket.total += 1;
  }

  return buckets;
};

const getLogsPageData = (url: URL) => {
  const params = new URLSearchParams(url.searchParams);
  if (!params.has("preset") && !params.has("start")) params.set("preset", "last_hour");
  const state = resolveLogStateFromSearchParams(params);
  const range = resolveTimeFilter(state.time);
  const logs = filterAndSortLogs({
    time: state.time,
    activeFilters: state.filters.activeFilters,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
  });
  const selectedLog = state.selectedLogId
    ? (demoLogs.find((l) => l.id === state.selectedLogId) ?? null)
    : null;

  return {
    live: false,
    selectedLogId: state.selectedLogId,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder,
    time: state.time,
    filters: state.filters,
    logs,
    selectedLog,
    nextCursor: null,
    volumeBuckets: computeLogVolumeBuckets(logs, range.start, range.end),
    filterAttributes: logFilterAttributes,
  };
};

const queryLogById = (id: string) => ({
  success: true as const,
  data: { log: demoLogs.find((l) => l.id === id) ?? null },
});

const queryLogSuggestions = ({
  attribute,
  query = "",
}: {
  attribute: string;
  query?: string;
}) => {
  const counts = new Map<string, number>();
  for (const row of demoLogs) {
    for (const val of getLogAttributeValues(row, attribute)) {
      if (attribute === "resource.service.version" && val.length > 16) continue;
      if (val.toLowerCase().includes(query.toLowerCase())) {
        counts.set(val, (counts.get(val) ?? 0) + 1);
      }
    }
  }
  return {
    success: true as const,
    data: {
      values: [...counts.entries()]
        .map(([value, count]) => ({ value, count }))
        .slice(0, 15),
    },
  };
};

// Supporting read-only Cartlane pages for free sidebar exploration
const metricCatalog: MetricCatalogItem[] = [
  {
    name: "$request.duration",
    type: "histogram",
    unit: "ms",
    description: "Server span latency distribution derived from traces.",
    points: 128_410,
    services: 5,
    containers: 0,
    lastSeen: DEMO_NOW_ISO,
    lastValue: 418,
    isMonotonic: false,
  },
  {
    name: "$request.error_rate",
    type: "gauge",
    unit: "%",
    description: "Percentage of server spans ending in error.",
    points: 128_410,
    services: 5,
    containers: 0,
    lastSeen: DEMO_NOW_ISO,
    lastValue: 2.38,
    isMonotonic: false,
  },
  {
    name: "$request.count",
    type: "sum",
    unit: "{request}",
    description: "Server span request count derived from traces.",
    points: 128_410,
    services: 5,
    containers: 0,
    lastSeen: DEMO_NOW_ISO,
    lastValue: 428,
    isMonotonic: true,
  },
  {
    name: "db.client.connection.usage",
    type: "gauge",
    unit: "1",
    description: "Number of database pool connections currently in use.",
    points: 24_120,
    services: 2,
    containers: 0,
    lastSeen: DEMO_NOW_ISO,
    lastValue: 0.95,
    isMonotonic: false,
  },
];

const getMetricsPageData = (metricParam: string | undefined, url: URL) => {
  const sp = url.searchParams;
  const time =
    parseOptionalTimeFilter(sp) ?? ({ kind: "preset", preset: "last_hour" } as const);
  const search = sp.get("q")?.trim() ?? "";
  const aggregation = (sp.get("agg") || "p95") as
    | "p50"
    | "p95"
    | "p99"
    | "avg"
    | "min"
    | "max"
    | "count";
  const catalog = search
    ? metricCatalog.filter((m) => m.name.toLowerCase().includes(search.toLowerCase()))
    : metricCatalog;
  const decodedName = metricParam ? decodeURIComponent(metricParam) : "$request.duration";
  const selectedMetric =
    metricCatalog.find((m) => m.name === decodedName) ?? metricCatalog[0]!;
  const range = resolveTimeFilter(time);
  const spanMs = Math.max(range.end.getTime() - range.start.getTime(), 60_000);
  const stepMs = spanMs / 60;
  const deployMs = deploymentsList[0]!.deployedAt.getTime();

  const makeSeriesBuckets = (base: number, spikeAdd: number, jitter: number, seed: number) =>
    Array.from({ length: 60 }, (_, idx) => {
      const bStart = range.start.getTime() + idx * stepMs;
      const bEnd = bStart + stepMs;
      const noise = telemetryJitter(seed, idx) * 2.2;
      const extra = bStart >= deployMs ? spikeAdd : 0;
      const val =
        selectedMetric.name === "$request.error_rate"
          ? Number(Math.max(0.05, (base + extra + noise * jitter) / 100).toFixed(2))
          : selectedMetric.name === "db.client.connection.usage"
            ? Number(Math.min(1, Math.max(0.1, (base + extra + noise * jitter) / 500)).toFixed(2))
            : Math.max(12, Math.round(base + extra + noise * jitter));
      return {
        startAtUtc: new Date(bStart).toISOString(),
        endAtUtc: new Date(bEnd).toISOString(),
        value: val,
        points: 180 + ((idx * 19) % 50),
      };
    });

  return {
    layout: {
      time,
      search,
      live: false,
      aggregation,
      catalog,
      error: "",
    },
    detail: {
      time,
      live: false,
      search,
      metricName: selectedMetric.name,
      selectedMetric,
      aggregation,
      aggregationOptions: [
        { value: "p50" as const, label: "Median (p50)" },
        { value: "p95" as const, label: "95th percentile (p95)" },
        { value: "p99" as const, label: "99th percentile (p99)" },
        { value: "avg" as const, label: "Average" },
      ],
      metricsResult: {
        success: true as const,
        data: {
          summary: {
            totalPoints: selectedMetric.points,
            metricCount: 1,
            serviceCount: 3,
            environmentCount: 2,
            lastSeen: DEMO_NOW_ISO,
          },
          series: [
            {
              name: "payments-service",
              points: 42_180,
              buckets: makeSeriesBuckets(192, 226, 14, 61),
            },
            {
              name: "checkout-api",
              points: 52_840,
              buckets: makeSeriesBuckets(148, 136, 10, 73),
            },
            {
              name: "cart-service",
              points: 33_390,
              buckets: makeSeriesBuckets(76, 0, 6, 89),
            },
          ],
        },
      },
      deploymentMarkers: getMarkersForWindow(
        range.start.getTime(),
        range.end.getTime(),
      ),
    },
  };
};

const getServiceGraph = (time: TimeFilter): ServiceGraph => {
  const range = resolveTimeFilter(time);
  return {
    startAtUtc: range.start.toISOString(),
    endAtUtc: range.end.toISOString(),
    truncated: false,
    nodes: [
      {
        id: "storefront",
        technology: "sveltekit",
        name: "storefront",
        kind: "service",
        total: 342810,
        errors: 118,
        errorRate: 118 / 342810,
        p95LatencyMs: 124,
      },
      {
        id: "checkout-api",
        technology: "nodejs",
        name: "checkout-api",
        kind: "service",
        total: 52840,
        errors: 486,
        errorRate: 0.0092,
        p95LatencyMs: 284,
      },
      {
        id: "payments-service",
        technology: "go",
        name: "payments-service",
        kind: "service",
        total: 42180,
        errors: 1004,
        errorRate: 0.0238,
        p95LatencyMs: 418,
      },
      {
        id: "inventory-service",
        technology: "python",
        name: "inventory-service",
        kind: "service",
        total: 33390,
        errors: 18,
        errorRate: 18 / 33390,
        p95LatencyMs: 162,
      },
      {
        id: "cart-service",
        technology: "nodejs",
        name: "cart-service",
        kind: "service",
        total: 48200,
        errors: 8,
        errorRate: 8 / 48200,
        p95LatencyMs: 76,
      },
      {
        id: "shipping-service",
        technology: "rust",
        name: "shipping-service",
        kind: "service",
        total: 29400,
        errors: 6,
        errorRate: 6 / 29400,
        p95LatencyMs: 94,
      },
      {
        id: "external:database:postgres",
        technology: "postgresql",
        name: "postgres",
        kind: "database",
        total: 178420,
        errors: 428,
        errorRate: 428 / 178420,
        p95LatencyMs: 84,
      },
      {
        id: "external:external:api.stripe.com",
        name: "api.stripe.com",
        technology: "stripe",
        kind: "external",
        total: 24180,
        errors: 64,
        errorRate: 64 / 24180,
        p95LatencyMs: 312,
      },
    ],
    edges: [
      {
        source: "storefront",
        target: "checkout-api",
        total: 52840,
        errors: 486,
        errorRate: 0.0092,
      },
      {
        source: "checkout-api",
        target: "payments-service",
        total: 42180,
        errors: 1004,
        errorRate: 0.0238,
      },
      {
        source: "checkout-api",
        target: "inventory-service",
        total: 33390,
        errors: 18,
        errorRate: 18 / 33390,
      },
      {
        source: "checkout-api",
        target: "cart-service",
        total: 48200,
        errors: 8,
        errorRate: 8 / 48200,
      },
      {
        source: "checkout-api",
        target: "shipping-service",
        total: 29400,
        errors: 6,
        errorRate: 6 / 29400,
      },
      {
        source: "payments-service",
        target: "external:database:postgres",
        total: 44820,
        errors: 428,
        errorRate: 428 / 44820,
      },
      {
        source: "payments-service",
        target: "external:external:api.stripe.com",
        total: 24180,
        errors: 64,
        errorRate: 64 / 24180,
      },
      {
        source: "inventory-service",
        target: "external:database:postgres",
        total: 37300,
        errors: 0,
        errorRate: 0,
      },
    ],
  };
};

const getServiceMapPageData = (url: URL) => {
  const time =
    parseOptionalTimeFilter(url.searchParams) ??
    ({ kind: "preset", preset: "last_hour" } as const);
  return {
    time,
    graph: getServiceGraph(time),
  };
};

const demoIncidents = [
  {
    id: "inc_checkout_err",
    title: "High checkout error rate",
    severity: "critical" as const,
    status: "open" as const,
    sourceType: "alert" as const,
    sourceId: "alrt_checkout_err",
    sourceSnapshot: {
      ruleName: "High checkout error rate",
      comparator: ">",
      threshold: 2,
      windowMinutes: 5,
    },
    lastObservedValue: 2.38,
    entityId: APP_ID,
    entityName: "Cartlane",
    serviceName: "payments-service",
    openedAt: minsAgoDate(14),
    resolvedAt: null,
    dismissedAt: null,
    dismissedReason: null,
    dismissedReasonText: null,
  },
  {
    id: "inc_hb_past",
    title: "Nightly billing sync missed",
    severity: "warning" as const,
    status: "resolved" as const,
    sourceType: "heartbeat" as const,
    sourceId: "hb_billing_sync",
    sourceSnapshot: {
      heartbeatName: "Nightly billing sync",
      expectedEverySeconds: 3600,
      graceSeconds: 300,
      lastCheckInAt: minsAgoIso(18),
    },
    lastObservedValue: null,
    entityId: APP_ID,
    entityName: "Cartlane",
    serviceName: null,
    openedAt: minsAgoDate(19 * 60 + 5),
    resolvedAt: minsAgoDate(18 * 60 + 48),
    dismissedAt: null,
    dismissedReason: null,
    dismissedReasonText: null,
  },
];

const getIncidentsListPageData = () => ({
  incidents: demoIncidents,
});

const getIncidentDetailPageData = (incidentId: string) => {
  const incident =
    demoIncidents.find((i) => i.id === incidentId) ?? demoIncidents[0]!;
  return {
    incident,
    events:
      incident.id === "inc_checkout_err"
        ? [
            {
              id: "ievt_2",
              occurredAt: minsAgoDate(4),
              eventType: "alert.fired",
              metadata: { observedValue: 2.38 },
            },
            {
              id: "ievt_1",
              occurredAt: minsAgoDate(14),
              eventType: "incident.opened",
              metadata: { observedValue: 2.24 },
            },
          ]
        : [
            {
              id: "hevt_1",
              occurredAt: minsAgoDate(19 * 60 + 5),
              eventType: "heartbeat.missed",
              metadata: {},
            },
            {
              id: "hevt_2",
              occurredAt: minsAgoDate(18 * 60 + 48),
              eventType: "incident.resolved",
              metadata: {},
            },
          ],
    deliveries: [
      {
        id: "del_1",
        destinationName: "#ops-alerts",
        eventType: "alert.opened",
        status: "succeeded" as const,
        createdAt: incident.openedAt,
        deliveredAt: incident.openedAt,
        lastAttemptAt: incident.openedAt,
      },
      {
        id: "del_2",
        destinationName: "On-call email",
        eventType: "alert.opened",
        status: "succeeded" as const,
        createdAt: incident.openedAt,
        deliveredAt: incident.openedAt,
        lastAttemptAt: incident.openedAt,
      },
    ],
    recentDeployments:
      incident.id === "inc_checkout_err" ? [deploymentsList[0]!] : [],
    matchedDeploymentService: true,
  };
};

const alertsRules = [
  {
    id: "alrt_checkout_err",
    name: "High checkout error rate",
    comparator: "gt" as const,
    threshold: 2,
    windowMinutes: 5,
    renotifyMinutes: 15,
    isEnabled: true,
    isDraft: false,
    lastEvaluationStatus: "firing" as const,
    metricType: "gauge" as const,
    metricIsMonotonic: false,
    metricName: "$request.error_rate",
    metricAggregation: "avg",
    metricUnit: "%",
    metricAttributeFilters: [],
    scopeServicesInclude: ["payments-service"],
    scopeServicesExclude: [],
    scopeSpanNamesInclude: [],
    scopeSpanNamesExclude: [],
    scopeEnvironmentsInclude: ["production"],
    scopeEnvironmentsExclude: [],
    scopeScopesInclude: [],
    scopeScopesExclude: [],
    scopeContainerNamesInclude: [],
    scopeContainerNamesExclude: [],
    destinationIds: ["dest_slack_ops", "dest_email_oncall"],
    lastTriggeredAt: minsAgoDate(14),
    openIncident: {
      id: "inc_checkout_err",
      openedAt: minsAgoDate(14),
      lastObservedValue: 2.38,
    },
    openIncidentCount: 1,
    destinationCount: 2,
  },
  {
    id: "alrt_slow_p95",
    name: "Slow payments latency",
    comparator: "gt" as const,
    threshold: 500,
    windowMinutes: 15,
    renotifyMinutes: 30,
    isEnabled: true,
    isDraft: false,
    lastEvaluationStatus: "ok" as const,
    metricType: "histogram" as const,
    metricIsMonotonic: false,
    metricName: "$request.duration",
    metricAggregation: "p95",
    metricUnit: "ms",
    metricAttributeFilters: [],
    scopeServicesInclude: ["payments-service"],
    scopeServicesExclude: [],
    scopeSpanNamesInclude: [],
    scopeSpanNamesExclude: [],
    scopeEnvironmentsInclude: ["production"],
    scopeEnvironmentsExclude: [],
    scopeScopesInclude: [],
    scopeScopesExclude: [],
    scopeContainerNamesInclude: [],
    scopeContainerNamesExclude: [],
    destinationIds: ["dest_slack_ops"],
    lastTriggeredAt: minsAgoDate(60 * 26),
    openIncident: null,
    openIncidentCount: 0,
    destinationCount: 1,
  },
];

const demoDestinations = [
  {
    id: "dest_slack_ops",
    name: "#ops-alerts",
    kind: "slack" as const,
    isEnabled: true,
    emailRecipients: [],
    slackChannelName: "ops-alerts",
    webhookUrl: null,
  },
  {
    id: "dest_email_oncall",
    name: "On-call email",
    kind: "email" as const,
    isEnabled: true,
    emailRecipients: ["oncall@cartlane.example"],
    slackChannelName: null,
    webhookUrl: null,
  },
];

const getAlertsPageData = () => ({ rules: alertsRules });

const getAlertRuleDetailPageData = (ruleId: string) => ({
  rule: alertsRules.find((r) => r.id === ruleId) ?? alertsRules[0]!,
  destinations: demoDestinations,
});

const heartbeatMonitors = [
  {
    id: "hb_billing_sync",
    name: "Nightly billing sync",
    status: "healthy" as const,
    isPaused: false,
    expectedEverySeconds: 3600,
    graceSeconds: 300,
    lastCheckInAt: minsAgoDate(18),
    url: "https://ingest.orvo.sh/v1/heartbeats/hb_7c41d9e2",
    secretUrl: "https://ingest.orvo.sh/v1/heartbeats/hb_7c41d9e2",
    destinationIds: ["dest_slack_ops", "dest_email_oncall"],
    destinations: [
      { id: "dest_slack_ops", name: "#ops-alerts", kind: "slack" as const },
      { id: "dest_email_oncall", name: "On-call email", kind: "email" as const },
    ],
  },
];

const getHeartbeatsListPageData = () => ({
  monitors: heartbeatMonitors,
  destinations: heartbeatMonitors[0]!.destinations,
});

const getHeartbeatDetailPageData = () => {
  const monitor = heartbeatMonitors[0]!;
  const buckets = Array.from({ length: 30 }, (_, index) => {
    const startAt = new Date(DEMO_NOW_MS - (30 - index) * 3600_000);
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
  return {
    monitor,
    history: {
      buckets,
      recentCheckIns: [18, 78, 138, 198, 258].map((m) => ({
        checkedInAt: minsAgoDate(m),
      })),
    },
    destinations: monitor.destinations,
    incidents: [],
    incidentEvents: [
      {
        id: "hevt_3",
        occurredAt: minsAgoDate(18 * 60 + 48),
        eventType: "heartbeat.recovered" as const,
        incidentTitle: "Nightly billing sync missed",
        incidentId: "inc_hb_past",
      },
      {
        id: "hevt_1",
        occurredAt: minsAgoDate(19 * 60 + 5),
        eventType: "heartbeat.missed" as const,
        incidentTitle: "Nightly billing sync missed",
        incidentId: "inc_hb_past",
      },
    ],
  };
};

const demoHosts = [
  {
    id: "host_row_1",
    hostId: "i-08a4c21f9e301",
    displayName: "prod-api-eu-1",
    hostName: "ip-10-0-14-21",
    environment: "production",
    operatingSystem: "linux",
    architecture: "amd64",
    agentVersion: "0.1.5",
    latestAgentVersion: "0.1.5",
    createdAt: minsAgoDate(14 * 24 * 60),
    installedAt: minsAgoDate(14 * 24 * 60),
    cpuUtilization: 42,
    memoryUtilization: 64,
    diskUsedBytes: 48 * 1024 ** 3,
    diskTotalBytes: 120 * 1024 ** 3,
    load1m: 1.42,
    reporting: true,
    updateAvailable: false,
    lastSeen: minsAgoIso(1),
  },
  {
    id: "host_row_3",
    hostId: "i-09b7e12a4c810",
    displayName: "prod-payments-eu-1",
    hostName: "ip-10-0-18-44",
    environment: "production",
    operatingSystem: "linux",
    architecture: "arm64",
    agentVersion: "0.1.5",
    latestAgentVersion: "0.1.5",
    createdAt: minsAgoDate(9 * 24 * 60),
    installedAt: minsAgoDate(9 * 24 * 60),
    cpuUtilization: 78,
    memoryUtilization: 81,
    diskUsedBytes: 62 * 1024 ** 3,
    diskTotalBytes: 100 * 1024 ** 3,
    load1m: 3.16,
    reporting: true,
    updateAvailable: false,
    lastSeen: minsAgoIso(1),
  },
];

const getHostsListPageData = () => ({
  appId: APP_ID,
  hosts: demoHosts,
  telemetry: {
    checkedAt: DEMO_NOW_MS,
    data: {
      hostIds: demoHosts.map((h) => h.hostId),
      hosts: demoHosts,
    },
  },
});

const getHostDetailPageData = (hostRowId: string, url: URL) => {
  const host = demoHosts.find((h) => h.id === hostRowId) ?? demoHosts[0]!;
  const rawTime = url.searchParams.get("t");
  const time: "1h" | "4h" | "24h" | "7d" =
    rawTime && ["1h", "4h", "24h", "7d"].includes(rawTime)
      ? (rawTime as "1h" | "4h" | "24h" | "7d")
      : "1h";
  const spanMins = OVERVIEW_MINUTES[time];
  const stepMs = (spanMins * 60_000) / 30;
  const startMs = DEMO_NOW_MS - spanMins * 60_000;
  const series = Array.from({ length: 30 }, (_, idx) => {
    const wave = ((idx * 7) % 5) - 2;
    return {
      timestamp: new Date(startMs + idx * stepMs).toISOString(),
      cpuUtilization: Math.max(5, host.cpuUtilization + wave * 3),
      memoryUtilization: Math.max(10, host.memoryUtilization + wave * 1.5),
      diskUsedBytes: host.diskUsedBytes,
      load1m: Math.max(0.2, Number((host.load1m + wave * 0.12).toFixed(2))),
    };
  });
  return {
    appId: APP_ID,
    time,
    host,
    metrics: Promise.resolve({
      success: true as const,
      data: {
        hostName: host.hostName,
        operatingSystem: host.operatingSystem,
        architecture: host.architecture,
        agentVersion: host.agentVersion,
        reportedEnvironment: host.environment,
        updateAvailable: host.updateAvailable,
        reporting: host.reporting,
        lastSeen: host.lastSeen,
        cpuUtilization: host.cpuUtilization,
        memoryUtilization: host.memoryUtilization,
        diskUsedBytes: host.diskUsedBytes,
        diskTotalBytes: host.diskTotalBytes,
        load1m: host.load1m,
        series,
        filesystems: [
          {
            device: "/dev/nvme0n1p1",
            mountpoint: "/",
            type: "ext4",
            usedBytes: host.diskUsedBytes,
            totalBytes: host.diskTotalBytes,
            utilization: Math.round((host.diskUsedBytes / host.diskTotalBytes) * 100),
          },
        ],
      },
    }),
  };
};

const getSettingsPageData = () => ({
  apps: [{ id: APP_ID, name: "Cartlane", logo: cartlaneLogo }],
  currentApp: { id: APP_ID, name: "Cartlane", logo: cartlaneLogo },
  canDeleteApp: true,
});

const queryAppSearch = (term: string) => {
  const q = term.trim().toLowerCase();
  if (!q) return { success: true as const, data: { groups: [] } };

  const groups: Array<{
    label: string;
    route: string;
    items: Array<{ id: string; name: string; detail?: string }>;
  }> = [];

  const matchingDeployments = deploymentsList
    .filter(
      (d) =>
        d.version.toLowerCase().includes(q) ||
        d.service.toLowerCase().includes(q) ||
        d.commitMessage.toLowerCase().includes(q),
    )
    .map((d) => ({
      id: d.id,
      name: `${d.service} ${d.version}`,
      detail: d.environment,
    }));
  if (matchingDeployments.length) {
    groups.push({
      label: "Deployments",
      route: "deployments",
      items: matchingDeployments,
    });
  }

  const matchingTraces = demoTraces
    .filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.service_names.some((s) => s.toLowerCase().includes(q)),
    )
    .slice(0, 3)
    .map((t) => ({
      id: t.id,
      name: t.name,
      detail: `${t.version} · ${t.error_count > 0 ? "error" : "ok"}`,
    }));
  if (matchingTraces.length) {
    groups.push({
      label: "Traces",
      route: "traces",
      items: matchingTraces,
    });
  }

  const matchingIncidents = demoIncidents
    .filter((i) => i.title.toLowerCase().includes(q))
    .map((i) => ({ id: i.id, name: i.title, detail: i.status }));
  if (matchingIncidents.length) {
    groups.push({
      label: "Incidents",
      route: "incidents",
      items: matchingIncidents,
    });
  }

  return { success: true as const, data: { groups } };
};

export {
  alertsRules,
  FEATURED_TRACE_ID,
  allMarkers,
  buildCorrelatedLogHref,
  demoDestinations,
  deploymentsList,
  filterAndSortLogs,
  filterAndSortTraces,
  getAlertRuleDetailPageData,
  getAlertsPageData,
  getDashboardDetailPageData,
  getDashboardsListPageData,
  getDeploymentDetailPageData,
  getDeploymentsPageData,
  getHeartbeatDetailPageData,
  getHeartbeatsListPageData,
  getHostDetailPageData,
  getHostsListPageData,
  getIncidentDetailPageData,
  getIncidentsListPageData,
  getLogsPageData,
  getMarkersForWindow,
  getMetricsPageData,
  getHomePageData,
  getServiceGraph,
  getServiceMapPageData,
  getSettingsPageData,
  getTraceDetailPageData,
  getTracesPageData,
  metricCatalog,
  queryAppSearch,
  queryDashboardPanelData,
  queryDeploymentComparison,
  queryLogById,
  queryLogSuggestions,
  queryTraceSuggestions,
};
