import type { Logger } from "@repo/logger";

import { BaseWorker } from "./base-worker";

class UptimeWorker extends BaseWorker {
  name = "uptime";
  cron = "* * * * *";

  constructor(
    logger: Logger,
    private uptimeService: {
      evaluateUptimeMonitors: () => Promise<unknown>;
      checkProberHealth: () => Promise<unknown>;
    },
  ) {
    super(logger, "UptimeWorker");
  }

  protected async run() {
    await this.uptimeService.evaluateUptimeMonitors();
    await this.uptimeService.checkProberHealth();
  }
}

export { UptimeWorker };
