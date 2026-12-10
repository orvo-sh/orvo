import { Instrument } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { DB } from "@repo/db";
import type { Logger } from "@repo/logger";
import { z } from "zod";
import { createGetDeployment } from "./methods/get-deployment";
import { createGetDeploymentComparison } from "./methods/get-deployment-comparison";
import { createGetDeploymentMarkers } from "./methods/get-deployment-markers";
import { createGetRecentDeployments } from "./methods/get-recent-deployments";
import { createListDeployments } from "./methods/list-deployments";
import {
  getDeploymentComparisonInputSchema,
  getDeploymentInputSchema,
  getDeploymentMarkersInputSchema,
  getRecentDeploymentsInputSchema,
  listDeploymentsInputSchema,
} from "./schema";

@Instrument({ prefix: "deployments" })
class DeploymentService {
  private logger: Logger;
  private listDeploymentsMethod: ReturnType<typeof createListDeployments>;
  private getDeploymentMethod: ReturnType<typeof createGetDeployment>;
  private getDeploymentMarkersMethod: ReturnType<
    typeof createGetDeploymentMarkers
  >;
  private getDeploymentComparisonMethod: ReturnType<
    typeof createGetDeploymentComparison
  >;
  private getRecentDeploymentsMethod: ReturnType<
    typeof createGetRecentDeployments
  >;

  constructor(db: DB, clickhouse: ClickHouse, logger: Logger) {
    this.logger = logger.child("DeploymentService");
    this.listDeploymentsMethod = createListDeployments({
      db,
      logger: this.logger,
    });
    this.getDeploymentMethod = createGetDeployment({
      db,
      logger: this.logger,
    });
    this.getDeploymentMarkersMethod = createGetDeploymentMarkers({
      db,
      logger: this.logger,
    });
    this.getDeploymentComparisonMethod = createGetDeploymentComparison({
      db,
      clickhouse,
      logger: this.logger,
    });
    this.getRecentDeploymentsMethod = createGetRecentDeployments({
      db,
      logger: this.logger,
    });
  }

  async listDeployments(
    input: z.input<typeof listDeploymentsInputSchema>,
    context: { appId: string },
  ) {
    return this.listDeploymentsMethod(input, context);
  }

  async getDeployment(
    input: z.input<typeof getDeploymentInputSchema>,
    context: { appId: string },
  ) {
    return this.getDeploymentMethod(input, context);
  }

  async getDeploymentMarkers(
    input: z.input<typeof getDeploymentMarkersInputSchema>,
    context: { appId: string },
  ) {
    return this.getDeploymentMarkersMethod(input, context);
  }

  async getDeploymentComparison(
    input: z.input<typeof getDeploymentComparisonInputSchema>,
    context: { appId: string },
  ) {
    return this.getDeploymentComparisonMethod(input, context);
  }

  async getRecentDeployments(
    input: z.input<typeof getRecentDeploymentsInputSchema>,
    context: { appId: string },
  ) {
    return this.getRecentDeploymentsMethod(input, context);
  }
}

export * from "./schema";
export { DeploymentService };
