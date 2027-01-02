import { beforeEach, describe, expect, it } from "vitest";
import {
  getDeploymentDetailPageData,
  getLogsPageData,
  getOverviewPageData,
  getTraceDetailPageData,
  getTracesPageData,
} from "../src/fixtures/demo-data";
import {
  getUnsupportedReason,
  goto,
  replaceState,
} from "../src/stubs/app-navigation";
import {
  page,
  syncInitialDemoLocation,
  toHistoryState,
} from "../src/stubs/app-state.svelte";
import { navigationPages } from "../src/stubs/navigation-catalog";
import {
  createDashboardCommand,
  getDeploymentComparisonQuery,
  resolveIncidentCommand,
  resolveScoutNavigation,
} from "../src/stubs/remote";

describe("Orvo static interactive demo contracts", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/a/app_orvo/overview");
    syncInitialDemoLocation();
  });

  it("reconciles overview -> v2.14.3 before/after -> version-filtered traces -> checkout pool span -> trace_id filtered logs", async () => {
    const overview = getOverviewPageData(
      new URL("https://demo.orvo.sh/a/app_orvo/overview?t=1h"),
    );
    expect(overview.traceMetrics.summary.errorRate).toBeCloseTo(0.0238, 4);
    expect(overview.deploymentMarkers.some((m) => m.id === "dep_v2_14_3")).toBe(true);
    // Chart buckets contain realistic non-flat variance
    const uniqueErrors = new Set(
      overview.traceMetrics.buckets.map((b) => b.errorRate.toFixed(5)),
    );
    expect(uniqueErrors.size).toBeGreaterThan(20);

    const depDetail = getDeploymentDetailPageData(
      "dep_v2_14_3",
      new URL("https://demo.orvo.sh/a/app_orvo/deployments/dep_v2_14_3"),
    );
    expect(depDetail.comparison.errorRate.before).toBe(0.42);
    expect(depDetail.comparison.errorRate.after).toBe(2.38);
    expect(depDetail.comparison.explore.traceVersionFilter).toEqual({
      attribute: "resource.service.version",
      value: "v2.14.3",
    });

    const widerWindow = await getDeploymentComparisonQuery({
      id: "dep_v2_14_3",
      window: "1h",
    }).run();
    expect(widerWindow.success).toBe(true);
    expect(widerWindow.data.isPartialWindow).toBe(true);

    // Genuine version filter distinguishes v2.14.3 regression from v2.14.2 healthy baseline
    const v2143Url = new URL("https://demo.orvo.sh/a/app_orvo/traces");
    v2143Url.searchParams.append(
      "filter",
      JSON.stringify({
        attribute: "resource.service.version",
        operator: "eq",
        value: "v2.14.3",
      }),
    );
    v2143Url.searchParams.append(
      "filter",
      JSON.stringify({
        attribute: "trace.status",
        operator: "eq",
        value: "error",
      }),
    );
    expect(
      getTracesPageData(v2143Url).traces.map((t) => t.id),
    ).toContain("cartlane-checkout");

    const v2142Url = new URL("https://demo.orvo.sh/a/app_orvo/traces");
    v2142Url.searchParams.append(
      "filter",
      JSON.stringify({
        attribute: "resource.service.version",
        operator: "eq",
        value: "v2.14.2",
      }),
    );
    const v2142Traces = getTracesPageData(v2142Url).traces;
    expect(v2142Traces.length).toBeGreaterThan(0);
    expect(v2142Traces.every((t) => t.error_count === 0)).toBe(true);

    // Pool span uses genuine product attributes only (no fake link prefix)
    const traceDetail = getTraceDetailPageData("cartlane-checkout");
    const poolSpan = traceDetail.spans.find((s) => s.span_id === "pool");
    expect(poolSpan).toBeDefined();
    expect(poolSpan!.span_attributes["db.pool.active"]).toBe("20");
    expect(poolSpan!.span_attributes["correlated.log"]).toBeUndefined();

    // Filtering logs by real `trace_id = cartlane-checkout` returns correlated logs with reverse `trace_id`
    const logsUrl = new URL("https://demo.orvo.sh/a/app_orvo/logs");
    logsUrl.searchParams.append(
      "filter",
      JSON.stringify({
        attribute: "trace_id",
        operator: "eq",
        value: "cartlane-checkout",
      }),
    );
    logsUrl.searchParams.set("log", "cartlane-003");
    const logsPage = getLogsPageData(logsUrl);
    expect(logsPage.logs.length).toBeGreaterThan(0);
    expect(logsPage.logs.every((l) => l.trace_id === "cartlane-checkout")).toBe(true);
    expect(logsPage.selectedLog?.id).toBe("cartlane-003");
    expect(logsPage.selectedLog?.trace_id).toBe("cartlane-checkout");
  });

  it("serializes History pushState/replaceState without Svelte proxies and excludes uptime/status/mutations", async () => {
    await goto("/a/app_orvo/deployments/dep_v2_14_3", {
      state: { from: "overview" },
    });
    expect(window.location.pathname).toBe("/a/app_orvo/deployments/dep_v2_14_3");
    expect(() => structuredClone(window.history.state)).not.toThrow();

    replaceState("/a/app_orvo/deployments/dep_v2_14_3?window=1h", page.state);
    expect(window.location.search).toBe("?window=1h");
    expect(() => structuredClone(toHistoryState(page.state))).not.toThrow();

    const paths = navigationPages.map((p) => p.path);
    expect(paths).not.toContain("uptime");
    expect(paths).not.toContain("status-pages");
    expect(
      getUnsupportedReason(new URL("https://demo.orvo.sh/a/app_orvo/uptime")),
    ).toMatch(/excluded/i);

    expect((await resolveScoutNavigation()).success).toBe(false);
    expect((await createDashboardCommand()).success).toBe(false);
    expect((await resolveIncidentCommand()).success).toBe(false);
  });
});
