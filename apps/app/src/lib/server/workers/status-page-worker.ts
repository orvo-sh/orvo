import type { Logger } from "@repo/logger";

import { BaseWorker } from "./base-worker";

/** Publishes changed status pages, checks pending custom domains and writes the publisher heartbeat. */
class StatusPageWorker extends BaseWorker {
  name = "status-pages";
  cron = "* * * * *";

  constructor(
    logger: Logger,
    private statusPageService: {
      publishStatusPages: () => Promise<unknown>;
    },
  ) {
    super(logger, "StatusPageWorker");
  }

  protected async run() {
    await this.statusPageService.publishStatusPages();
  }
}

export { StatusPageWorker };
