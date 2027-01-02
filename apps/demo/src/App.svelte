<script lang="ts">
  import { onMount } from "svelte";
  import { ModeWatcher } from "mode-watcher";
  import * as Chat from "$lib/chat";
  import * as LeftRail from "$lib/left-rail";
  import * as RightRail from "$lib/right-rail";
  import { provideDeploymentMarkers } from "$lib/preferences/deployment-markers";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import { Toaster, toast } from "@repo/components/ui/sonner";
  import * as Tooltip from "@repo/components/ui/tooltip";

  import AppSidebar from "@app/routes/(dashboard)/a/[app_id]/_components/app-sidebar/app-sidebar.svelte";
  import OverviewPage from "@app/routes/(dashboard)/a/[app_id]/overview/+page.svelte";
  import DashboardsListPage from "@app/routes/(dashboard)/a/[app_id]/dashboards/+page.svelte";
  import DashboardDetailPage from "@app/routes/(dashboard)/a/[app_id]/dashboards/[dashboard_id]/+page.svelte";
  import DeploymentsPage from "@app/routes/(dashboard)/a/[app_id]/deployments/+page.svelte";
  import DeploymentDetailPage from "@app/routes/(dashboard)/a/[app_id]/deployments/[deployment_id]/+page.svelte";
  import TracesPage from "@app/routes/(dashboard)/a/[app_id]/traces/+page.svelte";
  import TraceDetailPage from "@app/routes/(dashboard)/a/[app_id]/traces/[trace_id]/+page.svelte";
  import LogsPage from "@app/routes/(dashboard)/a/[app_id]/logs/+page.svelte";
  import MetricsLayout from "@app/routes/(dashboard)/a/[app_id]/metrics/+layout.svelte";
  import MetricDetailPage from "@app/routes/(dashboard)/a/[app_id]/metrics/[metric_name]/+page.svelte";
  import ServiceMapPage from "@app/routes/(dashboard)/a/[app_id]/service-map/+page.svelte";
  import IncidentsListPage from "@app/routes/(dashboard)/a/[app_id]/incidents/+page.svelte";
  import IncidentDetailPage from "@app/routes/(dashboard)/a/[app_id]/incidents/[incident_id]/+page.svelte";
  import AlertsPage from "@app/routes/(dashboard)/a/[app_id]/alerts/+page.svelte";
  import AlertRuleDetailPage from "@app/routes/(dashboard)/a/[app_id]/alerts/[rule_id]/+page.svelte";
  import HeartbeatsListPage from "@app/routes/(dashboard)/a/[app_id]/heartbeats/+page.svelte";
  import HeartbeatDetailPage from "@app/routes/(dashboard)/a/[app_id]/heartbeats/[heartbeat_monitor_id]/+page.svelte";
  import HostsListPage from "@app/routes/(dashboard)/a/[app_id]/hosts/+page.svelte";
  import HostDetailPage from "@app/routes/(dashboard)/a/[app_id]/hosts/[host_id]/+page.svelte";
  import ChatPage from "@app/routes/(dashboard)/a/[app_id]/chat/+page.svelte";
  import SettingsLayout from "@app/routes/(dashboard)/a/[app_id]/settings/+layout.svelte";
  import SettingsGeneralPage from "@app/routes/(dashboard)/a/[app_id]/settings/+page.svelte";

  import DemoGuide from "./demo-guide.svelte";
  import {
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
    getMetricsPageData,
    getOverviewPageData,
    getServiceMapPageData,
    getSettingsPageData,
    getTraceDetailPageData,
    getTracesPageData,
  } from "./fixtures/demo-data";
  import { navigateInternal } from "./stubs/app-navigation";
  import {
    APP_ID,
    getInvalidationVersion,
    page,
  } from "./stubs/app-state.svelte";

  provideDeploymentMarkers();

  const routeParts = $derived(page.url.pathname.split("/").filter(Boolean));
  const section = $derived(routeParts[2] ?? "overview");
  const subId = $derived(
    routeParts[3] ? decodeURIComponent(routeParts[3]) : undefined,
  );

  // Touch invalidationVersion so explicit invalidate() calls refresh derived route data.
  const overviewData = $derived.by(() => {
    getInvalidationVersion();
    return getOverviewPageData(page.url);
  });
  const dashboardsListData = $derived(getDashboardsListPageData());
  const dashboardDetailData = $derived(
    getDashboardDetailPageData(subId ?? "api-monitoring"),
  );
  const deploymentsData = $derived.by(() => {
    getInvalidationVersion();
    return getDeploymentsPageData(page.url);
  });
  const deploymentDetailData = $derived(
    getDeploymentDetailPageData(subId ?? "dep_v2_14_3", page.url),
  );
  const tracesData = $derived.by(() => {
    getInvalidationVersion();
    return getTracesPageData(page.url);
  });
  const traceDetailData = $derived(
    getTraceDetailPageData(subId ?? "8f3a9c2e7b104d65a1f092bc4e836d70"),
  );
  const logsData = $derived.by(() => {
    getInvalidationVersion();
    return getLogsPageData(page.url);
  });
  const metricsData = $derived(getMetricsPageData(routeParts[3], page.url));
  const serviceMapData = $derived(getServiceMapPageData(page.url));
  const incidentsListData = $derived(getIncidentsListPageData());
  const incidentDetailData = $derived(
    getIncidentDetailPageData(subId ?? "inc_checkout_err"),
  );
  const alertsData = $derived(getAlertsPageData());
  const alertRuleDetailData = $derived(
    getAlertRuleDetailPageData(subId ?? "alrt_checkout_err"),
  );
  const heartbeatsListData = $derived(getHeartbeatsListPageData());
  const heartbeatDetailData = $derived(getHeartbeatDetailPageData());
  const hostsListData = $derived(getHostsListPageData());
  const hostDetailData = $derived(
    getHostDetailPageData(subId ?? "host_row_1", page.url),
  );
  const settingsData = $derived(getSettingsPageData());

  onMount(() => {
    const handleUnsupportedLive = (event: MouseEvent) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest('[data-testid="live-refresh-toggle"]')
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      toast.info(
        "Live streaming is unavailable in this static demo. Refresh reads retained records.",
      );
    };
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor =
        event.target instanceof Element ? event.target.closest("a") : null;
      if (!anchor) return;
      const hrefAttr = anchor.getAttribute("href");
      if (
        !hrefAttr ||
        hrefAttr.startsWith("#") ||
        hrefAttr.startsWith("mailto:") ||
        hrefAttr.startsWith("tel:") ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      ) {
        return;
      }
      let resolved: URL;
      try {
        resolved = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }
      if (resolved.origin !== window.location.origin) return;

      event.preventDefault();
      navigateInternal(resolved, { type: "link" });
    };

    const handlePopState = (event: PopStateEvent) => {
      navigateInternal(new URL(window.location.href), {
        type: "popstate",
        state:
          event.state && typeof event.state === "object"
            ? (event.state as Record<string, unknown>)
            : {},
      });
    };

    window.addEventListener("click", handleUnsupportedLive, { capture: true });
    window.addEventListener("click", handleClick);
    window.addEventListener("popstate", handlePopState, { capture: true });
    return () => {
      window.removeEventListener("click", handleUnsupportedLive, {
        capture: true,
      });
      window.removeEventListener("click", handleClick);
      window.removeEventListener("popstate", handlePopState, { capture: true });
    };
  });
</script>

<ModeWatcher defaultMode="light" track={false} disableHeadScriptInjection />
<Toaster />
<Tooltip.Provider>
  <Chat.Provider appId={APP_ID}>
    <RightRail.Provider>
      <Sidebar.Provider class="h-dvh min-h-0 overflow-hidden">
        <LeftRail.Provider>
          <AppSidebar
            organizations={[{ id: "org_demo", name: "Orvo" }]}
            activeOrganizationId="org_demo"
            user={{
              id: "user_demo",
              name: "Demo",
              email: "",
            }}
            billingSummary={null}
          />

          <Sidebar.Inset
            class="demo-workspace h-dvh min-h-0 min-w-0 overflow-hidden"
          >
            <div
              class="demo-product flex min-h-0 min-w-0 flex-1 overflow-hidden"
            >
              <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                {#if section === "overview"}
                  {#key overviewData.time}
                    <OverviewPage data={overviewData as never} />
                  {/key}
                {:else if section === "dashboards" && !subId}
                  <DashboardsListPage data={dashboardsListData as never} />
                {:else if section === "dashboards" && subId}
                  <DashboardDetailPage data={dashboardDetailData as never} />
                {:else if section === "deployments" && !subId}
                  <DeploymentsPage data={deploymentsData as never} />
                {:else if section === "deployments" && subId}
                  {#key subId}
                    <DeploymentDetailPage
                      data={deploymentDetailData as never}
                    />
                  {/key}
                {:else if section === "traces" && !subId}
                  <TracesPage data={tracesData as never} />
                {:else if section === "traces" && subId}
                  {#key subId}
                    <TraceDetailPage data={traceDetailData as never} />
                  {/key}
                {:else if section === "logs"}
                  <LogsPage data={logsData as never} />
                {:else if section === "metrics"}
                  <MetricsLayout data={metricsData.layout as never}>
                    <MetricDetailPage data={metricsData.detail as never} />
                  </MetricsLayout>
                {:else if section === "service-map"}
                  <ServiceMapPage data={serviceMapData as never} />
                {:else if section === "incidents" && !subId}
                  <IncidentsListPage data={incidentsListData as never} />
                {:else if section === "incidents" && subId}
                  {#key subId}
                    <IncidentDetailPage data={incidentDetailData as never} />
                  {/key}
                {:else if section === "alerts" && !subId}
                  <AlertsPage data={alertsData as never} />
                {:else if section === "alerts" && subId}
                  {#key subId}
                    <AlertRuleDetailPage data={alertRuleDetailData as never} />
                  {/key}
                {:else if section === "heartbeats" && !subId}
                  <HeartbeatsListPage data={heartbeatsListData as never} />
                {:else if section === "heartbeats" && subId}
                  <HeartbeatDetailPage data={heartbeatDetailData as never} />
                {:else if section === "hosts" && !subId}
                  <HostsListPage data={hostsListData as never} />
                {:else if section === "hosts" && subId}
                  {#key subId}
                    <HostDetailPage data={hostDetailData as never} />
                  {/key}
                {:else if section === "chat"}
                  <ChatPage />
                {:else if section === "settings"}
                  <SettingsLayout>
                    <SettingsGeneralPage data={settingsData as never} />
                  </SettingsLayout>
                {:else}
                  <OverviewPage data={overviewData as never} />
                {/if}
                {#if (section === "traces" && !subId) || section === "logs"}
                  <p
                    class="border-border text-muted-foreground shrink-0 border-t px-3 py-1.5 text-[11px] leading-snug"
                    data-demo-sampling
                  >
                    Synthetic investigation sample · errors retained more
                    densely. Release charts show full traffic; lists and log
                    volume show retained records.
                  </p>
                {/if}
              </div>
              <Chat.Rail />
            </div>
            <DemoGuide />
          </Sidebar.Inset>
          <RightRail.Host />
        </LeftRail.Provider>
      </Sidebar.Provider>
    </RightRail.Provider>
  </Chat.Provider>
</Tooltip.Provider>
