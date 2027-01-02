import { onDestroy, tick } from "svelte";
import { toast } from "@repo/components/ui/sonner";
import { demoLimit } from "../sign-up";
import {
  APP_ID,
  bumpInvalidation,
  page,
  parseRouteParams,
  resolveRouteId,
  setDemoLocation,
} from "./app-state.svelte";

type AfterNavigatePayload = {
  from: { url: URL; params: Record<string, string>; route: { id: string } } | null;
  to: { url: URL; params: Record<string, string>; route: { id: string } } | null;
  type: "link" | "goto" | "popstate";
};

const afterCallbacks = new Set<(payload: AfterNavigatePayload) => void>();

const SUPPORTED_SECTIONS = new Set([
  "home",
  "dashboards",
  "deployments",
  "traces",
  "logs",
  "metrics",
  "incidents",
  "service-map",
  "alerts",
  "heartbeats",
  "hosts",
  "chat",
  "settings",
]);

const limits = {
  apps: demoLimit("Create your own apps with a free trial."),
  workspace: demoLimit("Open your own apps with a free trial."),
  uptime: demoLimit(
    "Uptime checks and status pages are ready in your own workspace.",
  ),
  alerts: demoLimit("Create alert rules in your own workspace."),
  settings: demoLimit("Manage settings in your own workspace."),
  dashboards: demoLimit("Build and edit dashboards in your own workspace."),
};

const getUnsupportedReason = (url: URL): string | null => {
  const parts = url.pathname.split("/").filter(Boolean);
  if (url.pathname === "/apps/new" || url.pathname === "/organizations/new")
    return limits.apps;
  if (parts[0] !== "a" || parts[1] !== APP_ID) return limits.workspace;
  const section = parts[2] ?? "home";
  if (section === "uptime" || section === "status-pages") return limits.uptime;
  if (!SUPPORTED_SECTIONS.has(section)) return limits.workspace;
  if (section === "alerts" && parts[3] === "new") return limits.alerts;
  if (section === "settings" && parts.length > 3) return limits.settings;
  if (["edit", "new", "duplicate"].some((key) => url.searchParams.get(key) === "1"))
    return limits.dashboards;
  return null;
};

type OnNavigate = Omit<AfterNavigatePayload, "type"> & {
  type: AfterNavigatePayload["type"];
  complete: Promise<void>;
};
const onNavigateCallbacks = new Set<
  (navigation: OnNavigate) => void | Promise<void>
>();
let latestNavigation = 0;

const navigateInternal = async (
  target: string | URL,
  opts?: {
    replaceState?: boolean;
    state?: Record<string, unknown>;
    type?: "link" | "goto" | "popstate";
  },
) => {
  const prevUrl = page.url;
  const nextUrl =
    target instanceof URL ? new URL(target.href) : new URL(target, prevUrl);

  nextUrl.searchParams.delete("live");
  // The app redirects these to Home too.
  if (/^\/a\/[^/]+\/(overview|chat)\/?$/.test(nextUrl.pathname))
    nextUrl.pathname = `/a/${APP_ID}/home`;
  const unsupported = getUnsupportedReason(nextUrl);
  if (unsupported) {
    toast.info(unsupported);
    return;
  }

  const fromSnap = {
    url: prevUrl,
    params: parseRouteParams(prevUrl.pathname),
    route: { id: resolveRouteId(prevUrl.pathname) },
  };

  const mode =
    opts?.type === "popstate"
      ? "pop"
      : opts?.replaceState
        ? "replace"
        : "push";
  const toSnap = {
    url: nextUrl,
    params: parseRouteParams(nextUrl.pathname),
    route: { id: resolveRouteId(nextUrl.pathname) },
  };

  const navType = opts?.type ?? "goto";

  // Like SvelteKit, wait for onNavigate callbacks (the composer's view
  // transition) before changing the page, then tell them it has rendered.
  const navigation = ++latestNavigation;
  let markComplete = () => {};
  const complete = new Promise<void>((done) => (markComplete = done));
  const pending = [...onNavigateCallbacks]
    .map((cb) => cb({ from: fromSnap, to: toSnap, type: navType, complete }))
    .filter((result) => result instanceof Promise);
  if (pending.length) await Promise.all(pending);
  if (navigation !== latestNavigation) return markComplete();

  setDemoLocation(nextUrl, opts?.state, mode);
  if (navType !== "popstate" && prevUrl.pathname === nextUrl.pathname) {
    window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
  }
  for (const cb of afterCallbacks) {
    try {
      cb({ from: fromSnap, to: toSnap, type: navType });
    } catch {
      // Keep navigation resilient across subscribers.
    }
  }
  await tick();
  markComplete();
};

const goto = async (
  url: string | URL,
  opts?: {
    replaceState?: boolean;
    noScroll?: boolean;
    keepFocus?: boolean;
    invalidateAll?: boolean;
    state?: Record<string, unknown>;
  },
) => {
  await navigateInternal(url, {
    replaceState: opts?.replaceState,
    state: opts?.state,
    type: "goto",
  });
  if (opts?.invalidateAll) bumpInvalidation();
};

const replaceState = (url: string | URL, state?: Record<string, unknown>) => {
  const nextUrl =
    url instanceof URL ? new URL(url.href) : new URL(url, page.url);
  setDemoLocation(nextUrl, state, "replace");
};

const pushState = (url: string | URL, state?: Record<string, unknown>) => {
  const nextUrl =
    url instanceof URL ? new URL(url.href) : new URL(url, page.url);
  setDemoLocation(nextUrl, state, "push");
};

const invalidate = async () => {
  bumpInvalidation();
};

const invalidateAll = async () => {
  bumpInvalidation();
};

const afterNavigate = (cb: (payload: AfterNavigatePayload) => void) => {
  afterCallbacks.add(cb);
  try {
    onDestroy(() => {
      afterCallbacks.delete(cb);
    });
  } catch {
    // Ignore when invoked outside component initialization.
  }
};

const beforeNavigate = (_cb: (navigation: never) => void) => {};
const onNavigate = (
  cb: (navigation: OnNavigate) => void | Promise<void>,
) => {
  onNavigateCallbacks.add(cb);
  onDestroy(() => {
    onNavigateCallbacks.delete(cb);
  });
};

export {
  afterNavigate,
  beforeNavigate,
  getUnsupportedReason,
  goto,
  invalidate,
  invalidateAll,
  navigateInternal,
  onNavigate,
  pushState,
  replaceState,
};
