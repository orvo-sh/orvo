import { Instrument } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import type { Logger } from "@repo/logger";
import type { MetricsService } from "../metrics";
import { createSearchApp } from "./methods/search-app";

@Instrument({ prefix: "appSearch" })
class AppSearchService {
  private searchAppMethod: ReturnType<typeof createSearchApp>;

  constructor(db: DB, logger: Logger, metricsService: MetricsService) {
    this.searchAppMethod = createSearchApp({
      db,
      logger: logger.child("AppSearchService"),
      getMetricOptions: (input, context) =>
        metricsService.getAlertMetricOptions(input, context),
    });
  }

  async searchApp(...args: Parameters<ReturnType<typeof createSearchApp>>) {
    return this.searchAppMethod(...args);
  }
}

export * from "./schema";
export { AppSearchService };
