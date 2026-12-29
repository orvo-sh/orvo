import type { Logger } from "@repo/logger";
import type { OrganizationService } from "../services/organization";
import { BaseWorker } from "./base-worker";

class ResourceDeletionWorker extends BaseWorker {
  name = "resource-deletions";
  cron = "* * * * *";

  constructor(
    logger: Logger,
    private organizationService: Pick<OrganizationService, "resumeDeletions">,
  ) {
    super(logger, "ResourceDeletionWorker");
  }

  protected async run() {
    await this.organizationService.resumeDeletions();
  }
}

export { ResourceDeletionWorker };
