import type { AgentService } from "$lib/server/services/agent";
import type { AlertRuleService } from "$lib/server/services/alert-rule";
import type { AppService } from "$lib/server/services/app";
import type { DashboardService } from "$lib/server/services/dashboard";
import type { DeploymentService } from "$lib/server/services/deployments";
import type { HeartbeatService } from "$lib/server/services/heartbeat";
import type { IncidentService } from "$lib/server/services/incident";
import type { LogsService } from "$lib/server/services/logs";
import type { MetricsService } from "$lib/server/services/metrics";
import type { TracesService } from "$lib/server/services/traces";

import { createMcpServer } from "./methods/create-server";

class McpService {
  constructor(
    private dependencies: {
      agentService: AgentService;
      alertRuleService: AlertRuleService;
      appService: AppService;
      dashboardService: DashboardService;
      deploymentsService: DeploymentService;
      heartbeatService: HeartbeatService;
      incidentService: IncidentService;
      logsService: LogsService;
      metricsService: MetricsService;
      tracesService: TracesService;
    },
  ) {}

  createServer(context: { organizationId: string; userId: string }) {
    return createMcpServer(this.dependencies, context);
  }
}

export { McpService };
