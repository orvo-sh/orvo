import { resolveTimeFilter, type TimeFilter } from "@app/lib/core/time-filter";
import type { DashboardPanel } from "@app/lib/dashboards/schema";
import type {
  ActiveLogFilter,
  LogSortBy,
  LogSortOrder,
} from "@app/routes/(dashboard)/a/[app_id]/logs/types";
import type {
  ActiveFilter as ActiveTraceFilter,
  TraceSortBy,
  TraceSortOrder,
} from "@app/routes/(dashboard)/a/[app_id]/traces/types";
import {
  demoDestinations,
  filterAndSortLogs,
  filterAndSortTraces,
  getMarkersForWindow,
  getServiceGraph,
  metricCatalog,
  queryAppSearch,
  queryDashboardPanelData,
  queryDeploymentComparison,
  queryLogById,
  queryLogSuggestions,
  queryTraceSuggestions,
} from "../fixtures/demo-data";

// Genuine read queries over deterministic Cartlane fixtures
const getDashboardPanelDataQuery = (input: {
  panel: DashboardPanel;
  timeRange: string;
  endAt?: string;
  fresh?: boolean;
  live?: boolean;
}) => {
  const result = queryDashboardPanelData(input);
  return Object.assign(Promise.resolve(result), {
    run: async () => result,
    refresh: async () => {},
  });
};

const getDashboardPanelDataBatchQuery = ({
  panels,
}: {
  panels: Parameters<typeof getDashboardPanelDataQuery>[0][];
}) => ({
  run: async () => panels.map((p) => queryDashboardPanelData(p)),
});

const getDeploymentMarkersQuery = (input?: { time?: TimeFilter }) => ({
  run: async () => {
    const range = resolveTimeFilter(
      input?.time ?? { kind: "preset", preset: "last_hour" },
    );
    return {
      success: true as const,
      data: {
        markers: getMarkersForWindow(range.start.getTime(), range.end.getTime()),
      },
    };
  },
});

const getDeploymentComparisonQuery = (input: {
  id: string;
  window: "15m" | "30m" | "1h" | "6h" | "24h";
}) => ({
  run: async () => ({
    success: true as const,
    data: queryDeploymentComparison(input.id, input.window),
  }),
});

const getTracesQuery = (input: {
  time: TimeFilter;
  sortBy: TraceSortBy;
  sortOrder: TraceSortOrder;
  conditions: ActiveTraceFilter[];
}) => ({
  run: async () => ({
    success: true as const,
    data: {
      traces: filterAndSortTraces(input),
      nextCursor: null,
    },
  }),
});

const getTraceFilterValueSuggestionsQuery = (input: {
  attribute: string;
  query?: string;
}) => ({
  run: async () => queryTraceSuggestions(input),
});

const getLogsQuery = (input: {
  time: TimeFilter;
  activeFilters: ActiveLogFilter[];
  sortBy: LogSortBy;
  sortOrder: LogSortOrder;
}) => ({
  run: async () => ({
    success: true as const,
    data: {
      logs: filterAndSortLogs(input),
      nextCursor: null,
    },
  }),
});

const getLogByIdQuery = (input: { id: string }) => ({
  run: async () => queryLogById(input.id),
});

const getLogFilterValueSuggestionsQuery = (input: {
  attribute: string;
  query?: string;
}) => ({
  run: async () => queryLogSuggestions(input),
});

const getServiceGraphQuery = (input?: { time?: TimeFilter }) => {
  const result = {
    success: true as const,
    data: getServiceGraph(input?.time ?? { kind: "preset", preset: "last_hour" }),
  };
  return Object.assign(Promise.resolve(result), {
    run: async () => result,
    refresh: async () => {},
  });
};

const searchAppQuery = (input: { term: string }) => ({
  run: async () => queryAppSearch(input.term),
});

const getAlertMetricOptionsQuery = (input?: { query?: string }) => ({
  run: async () => {
    const q = (input?.query ?? "").toLowerCase();
    return {
      success: true as const,
      data: {
        values: metricCatalog
          .filter((m) => m.name.toLowerCase().includes(q))
          .map((m) => ({
            value: m.name,
            type: m.type,
            unit: m.unit,
            isMonotonic: m.isMonotonic,
          })),
      },
    };
  },
});

const getContainerNameSuggestionsQuery = () => ({
  run: async () => ({
    success: true as const,
    data: { values: [] as Array<{ value: string; count: number }> },
  }),
});

const getNotificationDestinationsQuery = () => ({
  run: async () => ({
    success: true as const,
    data: { destinations: demoDestinations },
  }),
});

// Honest Scout & write-action restrictions in static demo
const resolveScoutNavigation = async () => ({
  success: false as const,
  error:
    "Live Scout model turns are disabled in this static demo. Use Find above to open pages, deployments, traces, or incidents.",
});

const completeScoutNavigation = async () => ({ success: true as const });

const demoUnavailable = (feature: string) => async () => ({
  success: false as const,
  error: `${feature} is unavailable in the static demo.`,
});

const createDashboardCommand = demoUnavailable("Creating dashboards");
const updateDashboardCommand = demoUnavailable("Saving dashboard edits");
const pinDashboardCommand = demoUnavailable("Pinning dashboards");
const deleteDashboardCommand = demoUnavailable("Deleting dashboards");
const discardDashboardDraftCommand = async () => ({ success: true as const });
const touchDashboardDraftCommand = async () => ({ success: true as const });

const createAlertRuleDraftCommand = demoUnavailable("Creating alert rules");
const updateAlertRuleCommand = demoUnavailable("Saving alert rules");
const deleteAlertRuleCommand = demoUnavailable("Deleting alert rules");
const setAlertRuleEnabledCommand = demoUnavailable("Toggling alert rules");
const discardAlertRuleDraftCommand = async () => ({ success: true as const });
const touchAlertRuleDraftCommand = async () => ({ success: true as const });

const createNotificationDestinationCommand = demoUnavailable(
  "Creating notification destinations",
);
const createHeartbeatMonitorCommand = demoUnavailable("Creating heartbeat monitors");
const updateHeartbeatMonitorCommand = demoUnavailable("Updating heartbeat monitors");
const deleteHeartbeatMonitorCommand = demoUnavailable("Deleting heartbeat monitors");
const toggleHeartbeatMonitorPausedCommand = demoUnavailable(
  "Pausing heartbeat monitors",
);

const createAgentEnrollmentCommand = demoUnavailable("Enrolling host agents");
const updateHostCommand = demoUnavailable("Editing host properties");
const deleteHostCommand = demoUnavailable("Deleting hosts");
const trackAgentSetup = async () => {};

const resolveIncidentCommand = demoUnavailable("Resolving incidents");
const dismissIncidentCommand = demoUnavailable("Dismissing incidents");

const updateAppCommand = demoUnavailable("Updating app settings");
const deleteAppCommand = demoUnavailable("Deleting apps");
const createBillingPortalCommand = demoUnavailable("Billing management");

export {
  completeScoutNavigation,
  createAgentEnrollmentCommand,
  createAlertRuleDraftCommand,
  createBillingPortalCommand,
  createDashboardCommand,
  createHeartbeatMonitorCommand,
  createNotificationDestinationCommand,
  deleteAlertRuleCommand,
  deleteAppCommand,
  deleteDashboardCommand,
  deleteHeartbeatMonitorCommand,
  deleteHostCommand,
  discardAlertRuleDraftCommand,
  discardDashboardDraftCommand,
  dismissIncidentCommand,
  getAlertMetricOptionsQuery,
  getContainerNameSuggestionsQuery,
  getDashboardPanelDataBatchQuery,
  getDashboardPanelDataQuery,
  getDeploymentComparisonQuery,
  getDeploymentMarkersQuery,
  getLogByIdQuery,
  getLogFilterValueSuggestionsQuery,
  getLogsQuery,
  getNotificationDestinationsQuery,
  getServiceGraphQuery,
  getTraceFilterValueSuggestionsQuery,
  getTracesQuery,
  pinDashboardCommand,
  resolveIncidentCommand,
  resolveScoutNavigation,
  searchAppQuery,
  setAlertRuleEnabledCommand,
  toggleHeartbeatMonitorPausedCommand,
  touchAlertRuleDraftCommand,
  touchDashboardDraftCommand,
  trackAgentSetup,
  updateAlertRuleCommand,
  updateAppCommand,
  updateDashboardCommand,
  updateHeartbeatMonitorCommand,
  updateHostCommand,
};
