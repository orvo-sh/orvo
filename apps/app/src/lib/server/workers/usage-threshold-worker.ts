import {
  sendUsageThresholdNoticeInputSchema,
  type BillingService,
} from "$lib/server/services/billing";
import type { Logger } from "@repo/logger";

import { BaseWorker } from "./base-worker";

/** Ingest inserts these jobs, and can only do so once this worker has created the queue. */
class UsageThresholdWorker extends BaseWorker {
  name = "billing-usage-threshold-notifications";
  cron = null;

  constructor(
    logger: Logger,
    private billingService: Pick<BillingService, "sendUsageThresholdNotice">,
  ) {
    super(logger, "UsageThresholdWorker");
  }

  protected async run(job: { id: string; data: unknown }) {
    await this.billingService.sendUsageThresholdNotice(
      sendUsageThresholdNoticeInputSchema.parse(job.data),
    );
  }
}

export { UsageThresholdWorker };
