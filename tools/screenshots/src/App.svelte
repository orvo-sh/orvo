<script lang="ts">
  import * as Sidebar from '@repo/components/ui/sidebar';
  import { Button } from '@repo/components/ui/button';
  import { IconDots } from '@tabler/icons-svelte';
  import AppSidebar from '@app/routes/(dashboard)/a/[app_id]/_components/app-sidebar/app-sidebar.svelte';
  import PageContainer from '@app/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte';
  import DashboardGrid from '@app/routes/(dashboard)/a/[app_id]/dashboards/_components/dashboard-grid.svelte';
  import HomePage from '@app/routes/(dashboard)/a/[app_id]/home/+page.svelte';
  import MetricsLayout from '@app/routes/(dashboard)/a/[app_id]/metrics/+layout.svelte';
  import MetricDetailPage from '@app/routes/(dashboard)/a/[app_id]/metrics/[metric_name]/+page.svelte';
  import AlertsPage from '@app/routes/(dashboard)/a/[app_id]/alerts/+page.svelte';
  import HeartbeatDetailPage from '@app/routes/(dashboard)/a/[app_id]/heartbeats/[heartbeat_monitor_id]/+page.svelte';
  import HostsPage from '@app/routes/(dashboard)/a/[app_id]/hosts/+page.svelte';
  import IncidentDetailPage from '@app/routes/(dashboard)/a/[app_id]/incidents/[incident_id]/+page.svelte';
  import DeploymentsPage from '@app/routes/(dashboard)/a/[app_id]/deployments/+page.svelte';
  import DeploymentDetailPage from '@app/routes/(dashboard)/a/[app_id]/deployments/[deployment_id]/+page.svelte';
  import LogsScene from './scenes/logs-scene.svelte';
  import TraceScene from './scenes/trace-scene.svelte';
  import { fastApiTrace } from './fixtures/trace-fixture';
  import ScoutScene from './scenes/scout-scene.svelte';
  import ServiceMapScene from './scenes/service-map-scene.svelte';
  import TraceSpanScene from './scenes/trace-span-scene.svelte';
  import AlertRuleScene from './scenes/alert-rule-scene.svelte';
  import TracesPage from '@app/routes/(dashboard)/a/[app_id]/traces/+page.svelte';
  import SettingsLayout from '@app/routes/(dashboard)/a/[app_id]/settings/+layout.svelte';
  import McpSettingsPage from '@app/routes/(dashboard)/a/[app_id]/settings/integrations/mcp/+page.svelte';
  import { dashboards } from './fixtures/dashboards';
  import {
    alertsData,
    deploymentDetailData,
    deploymentsListData,
    dailyHeartbeatData,
    heartbeatDetailData,
    hostsData,
    incidentDetailData,
    metricsDetailData,
    metricsErrorRateData,
    metricsLayoutData,
    homeData,
    slowTracesData
  } from './fixtures/product-fixtures';

  const params = new URLSearchParams(window.location.search);
  const scene = params.get('scene');
  const docsScene =
    scene?.endsWith('-docs') ||
    [
      'home',
      'metrics-errors',
      'trace-span',
      'traces-slow',
      'alert-rule',
      'heartbeat-daily',
      'mcp-settings'
    ].includes(scene ?? '') ||
    params.get('docs') === '1';
  const dashboard = dashboards.find((d) => d.slug === params.get('dashboard')) ?? dashboards[0];

  const titles: Record<string, string> = {
    home: 'Home',
    'home-marker-docs': 'Home',
    'logs-docs': 'Cartlane logs',
    trace: 'Cartlane checkout trace',
    'trace-docs': 'Cartlane checkout trace',
    'fastapi-trace-docs': 'FastAPI orders trace',
    'scout-docs': 'Cartlane checkout trace',
    'service-map': 'Service map',
    'service-map-docs': 'Service map',
    'metrics-docs': '$request.duration · Metrics',
    'alerts-docs': 'Alerts',
    'heartbeats-docs': 'Nightly billing sync · Heartbeats',
    'hosts-docs': 'Hosts',
    'incidents-docs': 'High checkout error rate · Incidents',
    'deployments-docs': 'Deployments',
    'deployment-detail-docs': 'v2.14.3 · Deployments',
    'scout-chat': 'Scout investigation',
    'metrics-errors': '$request.error_rate · Metrics',
    'trace-span': 'Cartlane checkout trace',
    'traces-slow': 'Traces',
    'alert-rule': 'High checkout error rate · Alerts',
    'heartbeat-daily': 'Nightly billing sync · Heartbeats',
    'mcp-settings': 'MCP'
  };
  const homeDashboards = dashboards.map(({ slug, name }) => ({ id: slug, name }));
  const pageTitle = (scene && titles[scene]) || dashboard.name;
</script>

<svelte:head>
  <title>{pageTitle} · Orvo</title>
</svelte:head>

<Sidebar.Provider class="h-dvh min-h-0 overflow-hidden">
  <AppSidebar
    organizations={[{ id: 'org_sopeasy', name: 'Sopeasy, LLC' }]}
    activeOrganizationId="org_sopeasy"
    user={{
      id: 'user_demo',
      name: docsScene ? 'Demo user' : 'Alex Rivera',
      email: 'demo@example.com'
    }}
    billingSummary={{
      billingPlan: 'pro',
      billingStatus: 'active',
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
        remainingCredits: 916
      }
    }}
  />
  <Sidebar.Inset class="h-dvh min-w-0 overflow-hidden">
    {#if scene === 'home'}
      <HomePage data={{ ...homeData, dashboards: homeDashboards } as never} />
    {:else if scene === 'home-marker-docs'}
      <HomePage data={homeData as never} />
    {:else if scene === 'service-map' || scene === 'service-map-docs'}
      <ServiceMapScene />
    {:else if scene === 'logs-docs'}
      <LogsScene />
    {:else if scene === 'metrics-docs'}
      <MetricsLayout data={metricsLayoutData as never}>
        <MetricDetailPage data={metricsDetailData as never} />
      </MetricsLayout>
    {:else if scene === 'alerts-docs'}
      <AlertsPage data={alertsData as never} />
    {:else if scene === 'heartbeats-docs'}
      <HeartbeatDetailPage data={heartbeatDetailData as never} />
    {:else if scene === 'hosts-docs'}
      <HostsPage data={hostsData as never} />
    {:else if scene === 'incidents-docs'}
      <IncidentDetailPage data={incidentDetailData as never} />
    {:else if scene === 'deployments-docs'}
      <DeploymentsPage data={deploymentsListData as never} />
    {:else if scene === 'deployment-detail-docs'}
      <DeploymentDetailPage data={deploymentDetailData as never} />
    {:else if scene === 'metrics-errors'}
      <MetricsLayout data={{ ...metricsLayoutData, aggregation: 'avg' } as never}>
        <MetricDetailPage data={metricsErrorRateData as never} />
      </MetricsLayout>
    {:else if scene === 'heartbeat-daily'}
      <HeartbeatDetailPage data={dailyHeartbeatData as never} />
    {:else if scene === 'trace-span'}
      <TraceSpanScene />
    {:else if scene === 'traces-slow'}
      <TracesPage data={slowTracesData as never} />
    {:else if scene === 'alert-rule'}
      <AlertRuleScene />
    {:else if scene === 'mcp-settings'}
      <SettingsLayout><McpSettingsPage /></SettingsLayout>
    {:else if scene === 'scout-chat'}
      <ScoutScene />
    {:else if scene === 'fastapi-trace-docs'}
      <TraceScene
        showScout={false}
        selectedSpanId="httpx"
        title={'GET /orders/{order_id}'}
        traceSpans={fastApiTrace}
      />
    {:else if scene === 'trace' || scene === 'trace-docs' || scene === 'scout-docs'}
      <TraceScene
        showScout={scene !== 'trace-docs'}
        selectedSpanId={docsScene ? 'pool' : 'stock'}
      />
    {:else}
      <PageContainer
        title={dashboard.name}
        back={{ href: '/a/app_orvo/dashboards', title: 'Dashboards' }}
        contentClass="overflow-hidden"
        scout={{} as never}
      >
        {#snippet actions()}
          <div
            class="bg-secondary flex gap-1 rounded-lg border p-0.75"
            role="group"
            aria-label="Time range"
          >
            {#each ['30m', '1h', '4h', '24h', '7d'] as range}<Button
                class="h-6"
                variant={range === '1h' ? 'default' : 'ghost'}
                size="sm"
                aria-pressed={range === '1h'}>{range}</Button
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
