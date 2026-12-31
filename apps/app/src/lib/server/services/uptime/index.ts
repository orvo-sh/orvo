import { Instrument } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { DB } from "@repo/db";
import type { Logger } from "@repo/logger";
import { z } from "zod";

import { createLoadDestinations } from "../heartbeat/shared";
import { createHasHeartbeatBillingAccess } from "../heartbeat/methods/has-billing-access";
import type { IncidentService } from "../incident";
import { createCheckProberHealth } from "./methods/check-prober-health";
import { createCreateUptimeMonitor } from "./methods/create-uptime-monitor";
import { createDeleteUptimeMonitor } from "./methods/delete-uptime-monitor";
import { createEvaluateUptimeMonitors } from "./methods/evaluate-uptime-monitors";
import { createGetUptimeHistory } from "./methods/get-uptime-history";
import { createGetUptimeMonitor } from "./methods/get-uptime-monitor";
import { createListUptimeMonitors } from "./methods/list-uptime-monitors";
import { createToggleUptimeMonitorPaused } from "./methods/toggle-uptime-monitor-paused";
import { createUpdateUptimeMonitor } from "./methods/update-uptime-monitor";
import {
  createUptimeMonitorInputSchema,
  deleteUptimeMonitorInputSchema,
  getUptimeMonitorInputSchema,
  toggleUptimeMonitorPausedInputSchema,
  updateUptimeMonitorInputSchema,
} from "./schema";

@Instrument({ prefix: "uptime" })
class UptimeService {
  private logger: Logger;
  private listUptimeMonitorsMethod: ReturnType<typeof createListUptimeMonitors>;
  private getUptimeMonitorMethod: ReturnType<typeof createGetUptimeMonitor>;
  private getUptimeHistoryMethod: ReturnType<typeof createGetUptimeHistory>;
  private createUptimeMonitorMethod: ReturnType<
    typeof createCreateUptimeMonitor
  >;
  private updateUptimeMonitorMethod: ReturnType<
    typeof createUpdateUptimeMonitor
  >;
  private deleteUptimeMonitorMethod: ReturnType<
    typeof createDeleteUptimeMonitor
  >;
  private toggleUptimeMonitorPausedMethod: ReturnType<
    typeof createToggleUptimeMonitorPaused
  >;
  private evaluateUptimeMonitorsMethod: ReturnType<
    typeof createEvaluateUptimeMonitors
  >;
  private checkProberHealthMethod: ReturnType<typeof createCheckProberHealth>;

  constructor(
    db: DB,
    clickhouse: ClickHouse,
    logger: Logger,
    incidentService: IncidentService,
    config: { appBaseUrl: string; subscriptionRequired: boolean },
  ) {
    this.logger = logger.child("UptimeService");
    const loadDestinations = createLoadDestinations({ db });

    this.listUptimeMonitorsMethod = createListUptimeMonitors({
      db,
      logger: this.logger,
    });
    this.getUptimeMonitorMethod = createGetUptimeMonitor({
      db,
      logger: this.logger,
    });
    this.getUptimeHistoryMethod = createGetUptimeHistory({
      db,
      clickhouse,
      logger: this.logger,
    });
    this.createUptimeMonitorMethod = createCreateUptimeMonitor({
      db,
      logger: this.logger,
      loadDestinations,
    });
    this.updateUptimeMonitorMethod = createUpdateUptimeMonitor({
      db,
      logger: this.logger,
      loadDestinations,
    });
    this.deleteUptimeMonitorMethod = createDeleteUptimeMonitor({
      db,
      logger: this.logger,
      incidentService,
    });
    this.toggleUptimeMonitorPausedMethod = createToggleUptimeMonitorPaused({
      db,
      logger: this.logger,
      incidentService,
    });
    this.checkProberHealthMethod = createCheckProberHealth({
      db,
      logger: this.logger,
    });
    this.evaluateUptimeMonitorsMethod = createEvaluateUptimeMonitors({
      db,
      logger: this.logger,
      incidentService,
      hasBillingAccess: createHasHeartbeatBillingAccess({
        db,
        subscriptionRequired: config.subscriptionRequired,
      }),
      config,
    });
  }

  async listUptimeMonitors(context: { appId: string }) {
    return this.listUptimeMonitorsMethod(context);
  }

  async getUptimeMonitor(
    input: z.input<typeof getUptimeMonitorInputSchema>,
    context: { appId: string },
  ) {
    return this.getUptimeMonitorMethod(input, context);
  }

  async getUptimeHistory(
    input: z.input<typeof getUptimeMonitorInputSchema>,
    context: { appId: string },
  ) {
    return this.getUptimeHistoryMethod(input, context);
  }

  async createUptimeMonitor(
    input: z.input<typeof createUptimeMonitorInputSchema>,
    context: { appId: string; userId: string },
  ) {
    return this.createUptimeMonitorMethod(input, context);
  }

  async updateUptimeMonitor(
    input: z.input<typeof updateUptimeMonitorInputSchema>,
    context: { appId: string; userId: string },
  ) {
    return this.updateUptimeMonitorMethod(input, context);
  }

  async deleteUptimeMonitor(
    input: z.input<typeof deleteUptimeMonitorInputSchema>,
    context: { appId: string },
  ) {
    return this.deleteUptimeMonitorMethod(input, context);
  }

  async toggleUptimeMonitorPaused(
    input: z.input<typeof toggleUptimeMonitorPausedInputSchema>,
    context: { appId: string; userId: string },
  ) {
    return this.toggleUptimeMonitorPausedMethod(input, context);
  }

  /** Reports prober regions that stopped sending results. */
  async checkProberHealth() {
    return this.checkProberHealthMethod();
  }

  async evaluateUptimeMonitors() {
    return this.evaluateUptimeMonitorsMethod();
  }
}

export * from "./schema";
export { UptimeService };
