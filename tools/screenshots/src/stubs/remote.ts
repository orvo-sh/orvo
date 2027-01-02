import type { DashboardPanel } from '@app/lib/dashboards/schema';
import { findPanelData } from '../fixtures/dashboards';

const getDashboardPanelDataQuery = (input: {
  panel: DashboardPanel;
  timeRange: string;
  endAt?: string;
  fresh?: boolean;
  live?: boolean;
}) => findPanelData(input.panel);

const getDashboardPanelDataBatchQuery = ({
  panels
}: {
  panels: Parameters<typeof getDashboardPanelDataQuery>[0][];
}) => ({ run: async () => panels.map(getDashboardPanelDataQuery) });

const searchAppQuery = () => ({
  run: async () => ({ success: true as const, data: { groups: [] } })
});

const resolveScoutNavigation = async () => ({
  success: false as const,
  error: 'Scout navigation is unavailable in this preview.'
});

const completeScoutNavigation = async () => ({ success: true as const });

const getDeploymentMarkersQuery = () => ({
  run: async () => ({
    success: true as const,
    data: { markers: [] as never[] }
  })
});

const getDeploymentComparisonQuery = () => ({
  run: async () => ({
    success: false as const,
    error: 'Comparison preview unavailable.'
  })
});

const noopCommand = async () => ({ success: true as const });
const createAlertRuleDraftCommand = noopCommand;
const createDashboardCommand = noopCommand;
const deleteAlertRuleCommand = noopCommand;
const setAlertRuleEnabledCommand = noopCommand;
const createHeartbeatMonitorCommand = noopCommand;
const updateHeartbeatMonitorCommand = noopCommand;
const deleteHeartbeatMonitorCommand = noopCommand;
const toggleHeartbeatMonitorPausedCommand = noopCommand;
const createAgentEnrollmentCommand = noopCommand;
const resolveIncidentCommand = noopCommand;
const dismissIncidentCommand = noopCommand;
const trackAgentSetup = async () => {};
const createBillingPortalCommand = noopCommand;
const getServiceGraphQuery = () => ({
  run: async () => ({ success: true as const, data: null })
});

const emptyValues = () => ({
  run: async () => ({
    success: true as const,
    data: { values: [] as never[] }
  })
});
const getAlertMetricOptionsQuery = emptyValues;
const getContainerNameSuggestionsQuery = emptyValues;
const getTraceFilterValueSuggestionsQuery = emptyValues;
const getTracesQuery = () => ({
  run: async () => ({
    success: true as const,
    data: { traces: [], nextCursor: null }
  })
});
const listMcpConnectionsQuery = async () => ({
  success: true as const,
  data: {
    connections: [
      {
        id: 'mcp_1',
        name: 'Claude Code',
        connectedAt: '2026-11-24T09:12:00.000Z'
      },
      { id: 'mcp_2', name: 'Cursor', connectedAt: '2026-11-19T14:40:00.000Z' }
    ]
  }
});
const revokeMcpConnectionCommand = noopCommand;

export {
  getContainerNameSuggestionsQuery,
  getAlertMetricOptionsQuery,
  getTraceFilterValueSuggestionsQuery,
  getTracesQuery,
  listMcpConnectionsQuery,
  revokeMcpConnectionCommand,
  completeScoutNavigation,
  createAgentEnrollmentCommand,
  createAlertRuleDraftCommand,
  createBillingPortalCommand,
  createDashboardCommand,
  createHeartbeatMonitorCommand,
  deleteAlertRuleCommand,
  deleteHeartbeatMonitorCommand,
  dismissIncidentCommand,
  getDashboardPanelDataBatchQuery,
  getDashboardPanelDataQuery,
  getDeploymentComparisonQuery,
  getDeploymentMarkersQuery,
  getServiceGraphQuery,
  resolveIncidentCommand,
  resolveScoutNavigation,
  searchAppQuery,
  setAlertRuleEnabledCommand,
  toggleHeartbeatMonitorPausedCommand,
  trackAgentSetup,
  updateHeartbeatMonitorCommand
};
