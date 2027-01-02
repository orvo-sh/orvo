import { resolveTimeFilter, type TimeFilter } from "@app/lib/core/time-filter";
import type { DashboardPanel } from "@app/lib/dashboards/schema";
import type { ChatContextDescriptor } from "@app/lib/chat/types";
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
  buildCorrelatedLogHref,
  demoDestinations,
  FEATURED_TRACE_ID,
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
import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
} from "../scout/conversations";
import { demoLimit } from "../sign-up";
import { APP_ID } from "./app-state.svelte";
import type { scoutSuggestions } from "./navigation-catalog";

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

// Find's Scout row opens real views for the prompts it suggests.
const TRACE_FILTERS = [
  { attribute: "resource.service.version", operator: "eq", value: "v2.14.3" },
  { attribute: "trace.status", operator: "eq", value: "error" },
];
const withFilters = (path: string, filters: object[]) =>
  `${path}?${new URLSearchParams(
    filters.map((filter) => ["filter", JSON.stringify(filter)]),
  )}`;
const scoutDestinations: Record<(typeof scoutSuggestions)[number], string> = {
  "Checkout errors after payments v2.14.3": withFilters(
    `/a/${APP_ID}/traces`,
    TRACE_FILTERS,
  ),
  "Show error traces for payments-service": withFilters(
    `/a/${APP_ID}/traces`,
    [
      { attribute: "service.name", operator: "eq", value: "payments-service" },
      TRACE_FILTERS[1]!,
    ],
  ),
  "Logs for the failed checkout": buildCorrelatedLogHref(FEATURED_TRACE_ID),
  "Open the latest deployment": `/a/${APP_ID}/deployments/dep_v2_14_3`,
  "Open the API monitoring dashboard": `/a/${APP_ID}/dashboards/api-monitoring`,
};
const scoutFindLimit = demoLimit(
  "Scout can open any view you describe in your own workspace.",
);

const resolveScoutNavigation = async ({ text }: { text: string }) => {
  const href = (scoutDestinations as Record<string, string | undefined>)[
    text.trim()
  ];
  return href
    ? {
        success: true as const,
        data: { kind: "destination" as const, id: "demo", href },
      }
    : { success: false as const, error: scoutFindLimit };
};

const completeScoutNavigation = async () => ({ success: true as const });

const listChatsQuery = () => ({
  run: async () => ({
    success: true as const,
    data: { chats: listConversations() },
  }),
});

const getChatQuery = ({ id }: { id: string }) => ({
  run: async () => {
    const conversation = getConversation(id);
    return conversation
      ? {
          success: true as const,
          data: { chat: conversation.thread, messages: conversation.messages },
        }
      : {
          success: false as const,
          error: "This conversation is no longer available.",
        };
  },
});

const createChatCommand = async ({
  context,
}: {
  context?: ChatContextDescriptor;
}) => ({
  success: true as const,
  data: {
    id: createConversation(
      context ? [{ ...context, id: "context", chatId: "" }] : [],
    ),
  },
});

const deleteChatCommand = async ({ id }: { id: string }) => {
  deleteConversation(id);
  return { success: true as const };
};

const createChatAttachmentUploadUrlCommand = async () => ({
  success: false as const,
  error: "Sign up to ask Scout about your own files.",
});

const needsWorkspace = (action: string) => {
  const error = demoLimit(`${action} in your own workspace.`);
  return async () => ({ success: false as const, error });
};

const createDashboardCommand = needsWorkspace("Build dashboards");
const updateDashboardCommand = needsWorkspace("Save dashboard changes");
const pinDashboardCommand = needsWorkspace("Pin dashboards");
const deleteDashboardCommand = needsWorkspace("Delete dashboards");
const discardDashboardDraftCommand = async () => ({ success: true as const });
const touchDashboardDraftCommand = async () => ({ success: true as const });

const createAlertRuleDraftCommand = needsWorkspace("Create alert rules");
const updateAlertRuleCommand = needsWorkspace("Save alert rules");
const deleteAlertRuleCommand = needsWorkspace("Delete alert rules");
const setAlertRuleEnabledCommand = needsWorkspace("Turn alert rules on or off");
const discardAlertRuleDraftCommand = async () => ({ success: true as const });
const touchAlertRuleDraftCommand = async () => ({ success: true as const });

const createNotificationDestinationCommand = needsWorkspace(
  "Add notification destinations",
);
const createHeartbeatMonitorCommand = needsWorkspace("Create heartbeats");
const updateHeartbeatMonitorCommand = needsWorkspace("Edit heartbeats");
const deleteHeartbeatMonitorCommand = needsWorkspace("Delete heartbeats");
const toggleHeartbeatMonitorPausedCommand = needsWorkspace("Pause heartbeats");

const createAgentEnrollmentCommand = needsWorkspace("Connect your hosts");
const updateHostCommand = needsWorkspace("Edit hosts");
const deleteHostCommand = needsWorkspace("Delete hosts");
const trackAgentSetup = async () => {};

const resolveIncidentCommand = needsWorkspace("Resolve incidents");
const dismissIncidentCommand = needsWorkspace("Dismiss incidents");

const updateAppCommand = needsWorkspace("Change app settings");
const deleteAppCommand = needsWorkspace("Delete apps");
const createBillingPortalCommand = needsWorkspace("Manage billing");

export {
  completeScoutNavigation,
  createChatAttachmentUploadUrlCommand,
  createChatCommand,
  deleteChatCommand,
  getChatQuery,
  listChatsQuery,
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
