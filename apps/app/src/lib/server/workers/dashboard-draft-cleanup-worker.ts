import type { DB } from "@repo/db";
import { dashboard } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { and, eq, lt } from "drizzle-orm";
import { BaseWorker } from "./base-worker";

class DashboardDraftCleanupWorker extends BaseWorker {
  name = "dashboard-draft-cleanup";
  cron = "0 0 * * *";

  constructor(
    logger: Logger,
    private db: DB,
  ) {
    super(logger, "DashboardDraftCleanupWorker");
  }

  protected async run() {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await this.db
      .delete(dashboard)
      .where(and(eq(dashboard.isDraft, true), lt(dashboard.updatedAt, cutoff)));
  }
}

export { DashboardDraftCleanupWorker };
