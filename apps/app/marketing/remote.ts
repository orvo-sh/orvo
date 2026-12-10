import type { DashboardPanel } from "../src/lib/dashboards/schema";
import { findPanelData } from "./fixtures";

// Vite aliases only this transport boundary. The grid, loader and panel renderers
// are the production components, with synthetic results injected locally.
const getDashboardPanelDataQuery = (input: {
  panel: DashboardPanel;
  timeRange: string;
  endAt?: string;
  fresh?: boolean;
  live?: boolean;
}) => findPanelData(input.panel);
const getDashboardPanelDataBatchQuery = ({
  panels,
}: {
  panels: Parameters<typeof getDashboardPanelDataQuery>[0][];
}) => ({ run: async () => panels.map(getDashboardPanelDataQuery) });
const searchAppQuery = () => ({
  run: async () => ({ success: true as const, data: { groups: [] } }),
});
const resolveScoutNavigation = async () => ({
  success: false as const,
  error: "Scout navigation is unavailable in this preview.",
});
const completeScoutNavigation = async () => ({ success: true as const });
const getDeploymentMarkersQuery = () => ({
  run: async () => ({
    success: true as const,
    data: { markers: [] as never[] },
  }),
});
const getDeploymentComparisonQuery = () => ({
  run: async () => ({
    success: false as const,
    error: "Comparison preview unavailable.",
  }),
});
export { resolveScoutNavigation, completeScoutNavigation };
export {
  getDashboardPanelDataQuery,
  getDashboardPanelDataBatchQuery,
  getDeploymentComparisonQuery,
  getDeploymentMarkersQuery,
  searchAppQuery,
};
