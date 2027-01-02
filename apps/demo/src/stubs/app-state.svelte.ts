import cartlaneLogo from "@screenshots/assets/cartlane-logo.jpeg";
import { dashboards } from "@screenshots/fixtures/dashboards";

const APP_ID = "app_orvo";
const DEFAULT_PATH = `/a/${APP_ID}/home`;

const toHistoryState = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object") return {};
  try {
    const raw = $state.snapshot(value);
    const cloned = structuredClone(raw);
    return cloned && typeof cloned === "object"
      ? (cloned as Record<string, unknown>)
      : {};
  } catch {
    try {
      const parsed = JSON.parse(JSON.stringify(value)) as unknown;
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
};

const normalizeInitialUrl = () => {
  const initial = new URL(window.location.href);
  if (initial.searchParams.has("live")) {
    initial.searchParams.delete("live");
    window.history.replaceState({}, "", `${initial.pathname}${initial.search}${initial.hash}`);
  }
  if (
    initial.pathname === "/" ||
    initial.pathname === `/a/${APP_ID}` ||
    initial.pathname === `/a/${APP_ID}/` ||
    initial.pathname === `/a/${APP_ID}/overview` ||
    initial.pathname === `/a/${APP_ID}/chat`
  ) {
    const dashboardSlug = initial.searchParams.get("dashboard");
    const targetPath = dashboardSlug
      ? `/a/${APP_ID}/dashboards/${encodeURIComponent(dashboardSlug)}`
      : DEFAULT_PATH;
    const next = new URL(targetPath, initial.origin);
    for (const [k, v] of initial.searchParams.entries()) {
      if (k !== "dashboard") next.searchParams.append(k, v);
    }
    window.history.replaceState(
      {},
      "",
      `${next.pathname}${next.search}${next.hash}`,
    );
    return next;
  }
  return initial;
};

const parseRouteParams = (pathname: string): Record<string, string> => {
  const parts = pathname.split("/").filter(Boolean);
  const params: Record<string, string> = { app_id: parts[1] || APP_ID };
  const section = parts[2];
  const id = parts[3] ? decodeURIComponent(parts[3]) : undefined;
  if (!id) return params;

  switch (section) {
    case "dashboards":
      params.dashboard_id = id;
      break;
    case "deployments":
      params.deployment_id = id;
      break;
    case "traces":
      params.trace_id = id;
      break;
    case "metrics":
      params.metric_name = parts[3]!;
      break;
    case "incidents":
      params.incident_id = id;
      break;
    case "heartbeats":
      params.heartbeat_monitor_id = id;
      break;
    case "alerts":
      params.rule_id = id;
      break;
    case "hosts":
      params.host_id = id;
      break;
    case "chat":
      params.chat_id = id;
      break;
  }
  return params;
};

const resolveRouteId = (pathname: string) => {
  const parts = pathname.split("/").filter(Boolean);
  const section = parts[2] ?? "home";
  if (parts[3]) {
    const paramMap: Record<string, string> = {
      dashboards: "[dashboard_id]",
      deployments: "[deployment_id]",
      traces: "[trace_id]",
      metrics: "[metric_name]",
      incidents: "[incident_id]",
      heartbeats: "[heartbeat_monitor_id]",
      alerts: "[rule_id]",
      hosts: "[host_id]",
      chat: "[chat_id]",
    };
    return `/(dashboard)/a/[app_id]/${section}/${paramMap[section] ?? parts[3]}`;
  }
  return `/(dashboard)/a/[app_id]/${section}`;
};

let currentUrl = $state<URL>(normalizeInitialUrl());
let currentState = $state<Record<string, unknown>>(
  toHistoryState(window.history.state),
);
let invalidationVersion = $state(0);

const pageData = {
  capabilities: {
    billing: true,
    email: true,
    feedback: true,
    github: true,
    scout: true,
    slack: true,
    statusPages: true,
    uploads: true,
    uptime: true,
  },
  deployment: { ingestBaseUrl: "https://ingest.orvo.sh", selfHosted: false },
  apps: [{ id: APP_ID, name: "Cartlane", logo: cartlaneLogo }],
  currentApp: { id: APP_ID, name: "Cartlane", logo: cartlaneLogo },
  dashboards: dashboards.map((d) => ({
    id: d.slug,
    name: d.name,
    pinned: true,
  })),
};

const page = {
  get url() {
    return currentUrl;
  },
  get params() {
    return parseRouteParams(currentUrl.pathname);
  },
  get route() {
    return { id: resolveRouteId(currentUrl.pathname) };
  },
  get state() {
    return currentState;
  },
  status: 200,
  error: null,
  data: pageData,
  form: null,
};

const navigating = {
  to: null as { url: URL } | null,
  from: null as { url: URL } | null,
  type: null as string | null,
  delta: null as number | null,
};

const setDemoLocation = (
  nextUrl: URL,
  nextState?: Record<string, unknown>,
  mode: "push" | "replace" | "pop" = "push",
) => {
  const plainState =
    nextState !== undefined
      ? toHistoryState(nextState)
      : mode === "pop"
        ? toHistoryState(window.history.state)
        : toHistoryState(currentState);
  const href = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;

  // Perform History API mutation with plain structured-cloneable state first so
  // URL bar, back/forward stack, and reactive `page.url` never diverge.
  if (mode === "push") {
    window.history.pushState(plainState, "", href);
  } else if (mode === "replace") {
    window.history.replaceState(plainState, "", href);
  }

  currentUrl = nextUrl;
  if (nextState !== undefined || mode === "pop") {
    currentState = plainState;
  }
};

const syncInitialDemoLocation = () => {
  currentUrl = normalizeInitialUrl();
  currentState = toHistoryState(window.history.state);
};

const bumpInvalidation = () => {
  invalidationVersion += 1;
};

const getInvalidationVersion = () => invalidationVersion;

export {
  APP_ID,
  bumpInvalidation,
  DEFAULT_PATH,
  getInvalidationVersion,
  navigating,
  page,
  parseRouteParams,
  resolveRouteId,
  setDemoLocation,
  syncInitialDemoLocation,
  toHistoryState,
};
