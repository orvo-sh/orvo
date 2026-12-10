import { createGetPanelDataBatch } from "./methods/get-panel-data-batch";
import type { MemoryCache } from "@repo/cache";
import { createGetCachedPanelData } from "./methods/get-cached-panel-data";
import { Instrument } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import type { ClickHouse } from "@repo/clickhouse";
import type { Logger } from "@repo/logger";
import { createDiscardDashboardDraft } from "./methods/discard-dashboard-draft";
import { createTouchDashboardDraft } from "./methods/touch-dashboard-draft";
import { createGetDashboards } from "./methods/get-dashboards";
import { createGetDashboard } from "./methods/get-dashboard";
import { createCreateDashboard } from "./methods/create-dashboard";
import { createUpdateDashboard } from "./methods/update-dashboard";
import { createDeleteDashboard } from "./methods/delete-dashboard";
import { createPinDashboard } from "./methods/pin-dashboard";
import { createGetPanelData } from "./methods/get-panel-data";

@Instrument({ prefix: "dashboard" })
class DashboardService {
  private discardDashboardDraftMethod: ReturnType<
    typeof createDiscardDashboardDraft
  >;
  private touchDashboardDraftMethod: ReturnType<
    typeof createTouchDashboardDraft
  >;
  private getDashboardsMethod: ReturnType<typeof createGetDashboards>;
  private getDashboardMethod: ReturnType<typeof createGetDashboard>;
  private createDashboardMethod: ReturnType<typeof createCreateDashboard>;
  private updateDashboardMethod: ReturnType<typeof createUpdateDashboard>;
  private deleteDashboardMethod: ReturnType<typeof createDeleteDashboard>;
  private pinDashboardMethod: ReturnType<typeof createPinDashboard>;
  private getPanelDataBatchMethod: ReturnType<typeof createGetPanelDataBatch>;
  private getPanelDataMethod: ReturnType<typeof createGetPanelData>;
  constructor(
    db: DB,
    clickhouse: ClickHouse,
    logger: Logger,
    options?: {
      panelCache: MemoryCache<
        Awaited<ReturnType<ReturnType<typeof createGetPanelData>>>
      >;
      runPanelQuery: <T>(load: () => Promise<T>) => Promise<T>;
    },
  ) {
    const childLogger = logger.child("DashboardService");
    this.discardDashboardDraftMethod = createDiscardDashboardDraft({
      db,
      logger: childLogger,
    });
    this.touchDashboardDraftMethod = createTouchDashboardDraft({
      db,
      logger: childLogger,
    });
    this.getDashboardsMethod = createGetDashboards({ db, logger: childLogger });
    this.getDashboardMethod = createGetDashboard({ db, logger: childLogger });
    this.createDashboardMethod = createCreateDashboard({
      db,
      logger: childLogger,
    });
    this.updateDashboardMethod = createUpdateDashboard({
      db,
      logger: childLogger,
    });
    this.deleteDashboardMethod = createDeleteDashboard({
      db,
      logger: childLogger,
    });
    this.pinDashboardMethod = createPinDashboard({ db, logger: childLogger });
    this.getPanelDataMethod = createGetCachedPanelData({
      logger: childLogger,
      getPanelData: createGetPanelData({ db, clickhouse, logger: childLogger }),
      cache: options?.panelCache,
      run: options?.runPanelQuery ?? ((load) => load()),
    });
    this.getPanelDataBatchMethod = createGetPanelDataBatch({
      getPanelData: this.getPanelDataMethod,
    });
  }
  discardDashboardDraft(
    ...args: Parameters<DashboardService["discardDashboardDraftMethod"]>
  ) {
    return this.discardDashboardDraftMethod(...args);
  }
  touchDashboardDraft(
    ...args: Parameters<DashboardService["touchDashboardDraftMethod"]>
  ) {
    return this.touchDashboardDraftMethod(...args);
  }
  getDashboards(...args: Parameters<DashboardService["getDashboardsMethod"]>) {
    return this.getDashboardsMethod(...args);
  }
  getDashboard(...args: Parameters<DashboardService["getDashboardMethod"]>) {
    return this.getDashboardMethod(...args);
  }
  createDashboard(
    ...args: Parameters<DashboardService["createDashboardMethod"]>
  ) {
    return this.createDashboardMethod(...args);
  }
  updateDashboard(
    ...args: Parameters<DashboardService["updateDashboardMethod"]>
  ) {
    return this.updateDashboardMethod(...args);
  }
  deleteDashboard(
    ...args: Parameters<DashboardService["deleteDashboardMethod"]>
  ) {
    return this.deleteDashboardMethod(...args);
  }
  pinDashboard(...args: Parameters<DashboardService["pinDashboardMethod"]>) {
    return this.pinDashboardMethod(...args);
  }
  getPanelDataBatch(
    ...args: Parameters<DashboardService["getPanelDataBatchMethod"]>
  ) {
    return this.getPanelDataBatchMethod(...args);
  }
  getPanelData(...args: Parameters<DashboardService["getPanelDataMethod"]>) {
    return this.getPanelDataMethod(...args);
  }
}
export * from "./schema";
export { DashboardService };
