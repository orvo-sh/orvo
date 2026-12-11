<script lang="ts">
  import ServiceMapShowcase from "./service-map-showcase.svelte";
  import TraceShowcase from "./trace-showcase.svelte";
  import LogsShowcase from "./logs-showcase.svelte";
  import ScoutShowcase from "./scout-showcase.svelte";
  import DeploymentsShowcase from "./deployments-showcase.svelte";
  import DashboardGrid from "../src/routes/(dashboard)/a/[app_id]/dashboards/_components/dashboard-grid.svelte";
  import AppSidebar from "../src/routes/(dashboard)/a/[app_id]/_components/app-sidebar/app-sidebar.svelte";
  import PageContainer from "../src/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import { Button } from "@repo/components/ui/button";
  import { IconDots } from "@tabler/icons-svelte";
  import { dashboards } from "./fixtures";
  const params = new URLSearchParams(window.location.search);
  const scene = params.get("scene");
  const serviceMapScene = scene === "service-map" || scene === "service-map-docs";
  const logsScene = scene === "logs-docs";
  const scoutChatScene = scene === "scout-chat";
  const deploymentsScene = scene === "deployments-docs";
  const deploymentDetailScene = scene === "deployment-detail-docs";
  const traceScene = scene === "trace" || scene === "trace-docs" || scene === "scout-docs";
  const docsScene = scene?.endsWith("-docs") || params.get("docs") === "1";
  const dashboard =
    dashboards.find((d) => d.slug === params.get("dashboard")) ?? dashboards[0];
</script>

<svelte:head
  ><title
    >{serviceMapScene ? "Service map" : logsScene ? "Cartlane logs" : deploymentsScene ? "Deployments" : deploymentDetailScene ? "v2.14.3 · Deployments" : scoutChatScene ? "Scout investigation" : traceScene ? "Cartlane checkout trace" : dashboard.name} · Orvo</title
  ></svelte:head
>
<Sidebar.Provider class="h-dvh min-h-0 overflow-hidden">
  <AppSidebar
    organizations={[{ id: "org_sopeasy", name: "Sopeasy, LLC" }]}
    activeOrganizationId="org_sopeasy"
    user={{
      id: "user_demo",
      name: docsScene ? "Demo user" : "Decie Femayi",
      email: "demo@example.com",
    }}
    billingSummary={{
      billingPlan: "pro",
      billingStatus: "active",
      trialStart: null,
      trialEnd: null,
      includedBytes: 150 * 1024 ** 3,
      usedBytes: 42.6 * 1024 ** 3,
      logsIngestedBytes: 18.4 * 1024 ** 3,
      tracesIngestedBytes: 19.7 * 1024 ** 3,
      metricsIngestedBytes: 4.5 * 1024 ** 3,
      usagePercent: 28.4,
      chatUsage: {
        includedCredits: 1200,
        usedCredits: 284,
        remainingCredits: 916,
      },
    }}
  />
  <Sidebar.Inset class="h-dvh min-w-0 overflow-hidden">
    {#if serviceMapScene}
      <ServiceMapShowcase />
    {:else if logsScene}
      <LogsShowcase />
    {:else if deploymentsScene}
      <DeploymentsShowcase mode="list" />
    {:else if deploymentDetailScene}
      <DeploymentsShowcase mode="detail" />
    {:else if scoutChatScene}
      <ScoutShowcase />
    {:else if traceScene}
      <TraceShowcase showScout={scene !== "trace-docs"} selectedSpanId={docsScene ? "pool" : "stock"} />
    {:else}
      <PageContainer
        title={dashboard.name}
        back={{ href: "/a/app_orvo/dashboards", title: "Dashboards" }}
        contentClass="overflow-hidden"
        scout={{} as never}
      >
        {#snippet actions()}
          <div
            class="flex gap-1 rounded-lg border bg-secondary p-0.75"
            role="group"
            aria-label="Time range"
          >
            {#each ["30m", "1h", "4h", "24h", "7d"] as range}<Button
                class="h-6"
                variant={range === "1h" ? "default" : "ghost"}
                size="sm"
                aria-pressed={range === "1h"}>{range}</Button
              >{/each}
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Dashboard actions"
            ><IconDots data-slot="button-icon" /></Button
          >
        {/snippet}
        <DashboardGrid
          panels={dashboard.fixtures.map((f) => f.panel)}
          editing={false}
          selectedId={null}
          timeRange="last_hour"
          refresh={0}
          onselect={() => {}}
          onclear={() => {}}
          onchange={() => {}}
          onduplicate={() => {}}
          ondelete={() => {}}
        />
      </PageContainer>
    {/if}
  </Sidebar.Inset>
</Sidebar.Provider>
