import { onDestroy } from "svelte";
import { toast } from "@repo/components/ui/sonner";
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
  "overview",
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

const getUnsupportedReason = (url: URL): string | null => {
  const parts = url.pathname.split("/").filter(Boolean);
  if (url.pathname === "/sign-in") {
    return "Authentication is disabled in the static demo.";
  }
  if (url.pathname === "/apps/new" || url.pathname === "/organizations/new") {
    return "Creating apps or organizations is unavailable in the static demo.";
  }
  if (parts[0] !== "a" || parts[1] !== APP_ID) {
    return "Only the Cartlane demo workspace is available in this preview.";
  }
  const section = parts[2] ?? "overview";
  if (section === "uptime" || section === "status-pages") {
    return "Uptime and status pages are excluded from the static demo.";
  }
  if (!SUPPORTED_SECTIONS.has(section)) {
    return "This view is unavailable in the static demo.";
  }
  if (section === "alerts" && parts[3] === "new") {
    return "Creating alert rules is unavailable in the static demo.";
  }
  if (section === "settings" && parts.length > 3) {
    return `${parts.slice(3).join(" / ").replaceAll("-", " ")} settings are unavailable in the static demo.`;
  }
  if (url.searchParams.get("edit") === "1" || url.searchParams.get("new") === "1" || url.searchParams.get("duplicate") === "1") {
    return "Dashboard editing is unavailable in the static demo.";
  }
  return null;
};

const navigateInternal = (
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
  setDemoLocation(nextUrl, opts?.state, mode);

  const toSnap = {
    url: nextUrl,
    params: parseRouteParams(nextUrl.pathname),
    route: { id: resolveRouteId(nextUrl.pathname) },
  };

  const navType = opts?.type ?? "goto";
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
  navigateInternal(url, {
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
const onNavigate = (_cb: (navigation: never) => void) => {};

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
