import type { MetricAggregation } from "$lib/metric-definitions";
import type { ClickHouse } from "@repo/clickhouse";
import type { DB, Tx } from "@repo/db";
import {
  alertRule,
  alertRuleDestination,
  app,
  deployment,
  incident,
  notificationDelivery,
} from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { genId } from "@repo/utils";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  gt,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { IncidentService } from "../services/incident";

import { queryMetric } from "../services/metrics/metric-query";
import { BaseWorker } from "./base-worker";

const evaluationIntervalMs = 60_000;
const leaseDurationMs = 60_000;
// Stop claiming before the next cron run; unfinished rules stay due and go first.
const runBudgetMs = 50_000;

const startOfMinute = (time: number) =>
  Math.floor(time / evaluationIntervalMs) * evaluationIntervalMs;

class ThresholdAlertWorker extends BaseWorker {
  name = "threshold-alerts";
  cron = "* * * * *";

  constructor(
    logger: Logger,
    private db: DB,
    private clickhouse: ClickHouse,
    private incidentService: IncidentService,
    private config: { appBaseUrl: string; concurrency?: number },
  ) {
    super(logger, "ThresholdAlertWorker");
  }

  protected async run() {
    await this.processDueRules();
  }

  private async processDueRules() {
    const startedAt = Date.now();
    let evaluated = 0;

    const evaluateUntilDone = async () => {
      while (Date.now() - startedAt < runBudgetMs) {
        const rule = await this.claimNextRule();
        if (!rule) return;
        // Due again on the next minute boundary, so the next cron run always finds
        // it. Counting from when evaluation finished would land just after that run.
        const nextEvaluationAt = new Date(
          startOfMinute(Date.now()) + evaluationIntervalMs,
        );

        try {
          await this.evaluateRule(rule);
        } catch (error) {
          this.logger.error(
            `processDueRules: failed to evaluate rule ${rule.id}`,
            error instanceof Error ? error : undefined,
          );
        }
        await this.finishRuleEvaluation(rule, nextEvaluationAt);
        evaluated += 1;
      }
    };

    await Promise.all(
      Array.from({ length: this.config.concurrency ?? 5 }, evaluateUntilDone),
    );

    if (Date.now() - startedAt >= runBudgetMs) {
      this.logger.warn("processDueRules: run ended with rules still due", {
        evaluated,
        durationMs: Date.now() - startedAt,
      });
    }
  }

  private async claimNextRule() {
    const now = new Date();
    const nextRule = this.db
      .select({ id: alertRule.id })
      .from(alertRule)
      .where(
        and(
          eq(alertRule.isEnabled, true),
          sql`EXISTS (SELECT 1 FROM app WHERE app.id = ${alertRule.appId} AND app.deletion_requested_at IS NULL)`,
          lte(alertRule.nextEvaluationAt, now),
          or(
            isNull(alertRule.evaluationLeaseExpiresAt),
            lt(alertRule.evaluationLeaseExpiresAt, now),
          ),
        ),
      )
      .orderBy(asc(alertRule.nextEvaluationAt))
      .limit(1)
      .for("update", { skipLocked: true });
    const [claimed] = await this.db
      .update(alertRule)
      .set({
        evaluationLeaseToken: genId("alse"),
        evaluationLeaseExpiresAt: new Date(now.getTime() + leaseDurationMs),
      })
      .where(eq(alertRule.id, sql`(${nextRule})`))
      .returning();

    return claimed ?? null;
  }

  private async lockRule(tx: Tx, rule: typeof alertRule.$inferSelect) {
    if (!rule.evaluationLeaseToken) return false;
    const [owned] = await tx
      .select({ id: alertRule.id })
      .from(alertRule)
      .where(
        and(
          eq(alertRule.id, rule.id),
          eq(alertRule.isEnabled, true),
          sql`EXISTS (SELECT 1 FROM app WHERE app.id = ${alertRule.appId} AND app.deletion_requested_at IS NULL)`,
          eq(alertRule.evaluationLeaseToken, rule.evaluationLeaseToken),
          gt(alertRule.evaluationLeaseExpiresAt, new Date()),
        ),
      )
      .for("update");
    return Boolean(owned);
  }

  private async evaluateRule(rule: typeof alertRule.$inferSelect) {
    const windowEndAt = new Date(startOfMinute(Date.now()));
    const windowStartAt = new Date(
      windowEndAt.getTime() - rule.windowMinutes * 60_000,
    );
    const [signals, openIncidents, destinations, currentApp] =
      await Promise.all([
        this.queryRuleSignals(rule, windowStartAt, windowEndAt),
        this.db.query.incident.findMany({
          where: and(
            eq(incident.appId, rule.appId),
            eq(incident.sourceType, "alert"),
            eq(incident.sourceId, rule.id),
            eq(incident.status, "open"),
          ),
          orderBy: [desc(incident.openedAt)],
        }),
        this.db.query.alertRuleDestination.findMany({
          where: eq(alertRuleDestination.ruleId, rule.id),
        }),
        this.db.query.app.findFirst({
          where: eq(app.id, rule.appId),
        }),
      ]);
    await this.db
      .update(alertRule)
      .set({
        lastEvaluationStatus: signals.some((signal) => signal.status === "ok")
          ? "ok"
          : "no_data",
      })
      .where(
        and(
          eq(alertRule.id, rule.id),
          eq(alertRule.evaluationLeaseToken, rule.evaluationLeaseToken!),
        ),
      );
    const openIncidentByEntityKey = new Map(
      openIncidents.map((incident) => [
        buildEntityKey(incident.entityType, incident.entityId),
        incident,
      ]),
    );

    for (const signal of signals) {
      const entityKey = buildEntityKey(signal.entityType, signal.entityId);
      const openIncident = openIncidentByEntityKey.get(entityKey) ?? null;

      if (signal.status === "no_data") {
        continue;
      }

      const shouldTrigger = compareValues(
        signal.value,
        rule.comparator,
        rule.threshold,
      );

      if (shouldTrigger && !openIncident) {
        await this.openIncident(
          rule,
          signal,
          windowStartAt,
          windowEndAt,
          destinations,
          currentApp?.name ?? "Orvo app",
        );
        continue;
      }

      if (shouldTrigger && openIncident) {
        await this.renotifyIncident(
          rule,
          openIncident,
          signal.value,
          windowStartAt,
          windowEndAt,
          destinations,
          currentApp?.name ?? "Orvo app",
        );
        continue;
      }

      if (!shouldTrigger && openIncident) {
        await this.resolveIncident(
          rule,
          openIncident,
          signal.value,
          windowStartAt,
          windowEndAt,
          destinations,
          currentApp?.name ?? "Orvo app",
        );
      }
    }
  }

  private async openIncident(
    rule: typeof alertRule.$inferSelect,
    signal: EvaluatedSignal & { status: "ok"; value: number },
    windowStartAt: Date,
    windowEndAt: Date,
    destinations: Array<typeof alertRuleDestination.$inferSelect>,
    appName: string,
  ) {
    const now = new Date();

    await this.db.transaction(async (tx) => {
      if (!(await this.lockRule(tx, rule))) return;
      const openedIncident = await this.incidentService.openOrGetIncident(
        {
          appId: rule.appId,
          sourceType: "alert",
          sourceId: rule.id,
          sourceKey: buildAlertSourceKey(
            rule.id,
            signal.entityType,
            signal.entityId,
          ),
          type: "alert_threshold",
          title: rule.name,
          severity: "critical",
          serviceName:
            rule.scopeServicesInclude.length === 1
              ? rule.scopeServicesInclude[0]
              : null,
          entityType: signal.entityType,
          entityId: signal.entityId,
          entityName: signal.entityName,
          sourceSnapshot: buildAlertIncidentSnapshot(
            rule,
            appName,
            signal.entityType,
            signal.entityId,
            signal.entityName,
          ),
          triggerEventType: "alert.fired",
          now,
          lastObservedAt: windowEndAt,
          lastObservedValue: signal.value,
          lastNotifiedAt: destinations.length > 0 ? now : null,
          openMetadata: buildAlertEventMetadata(
            windowStartAt,
            windowEndAt,
            signal.value,
          ),
          triggerMetadata: buildAlertEventMetadata(
            windowStartAt,
            windowEndAt,
            signal.value,
          ),
        },
        tx,
      );

      await tx
        .update(alertRule)
        .set({
          lastTriggeredAt: now,
          lastEvaluatedAt: now,
        })
        .where(eq(alertRule.id, rule.id));

      if (openedIncident.opened && destinations.length > 0) {
        const recentWindowStart = new Date(now.getTime() - 2 * 60 * 60_000);
        const recentDeployment =
          (rule.scopeServicesInclude.length > 0
            ? await tx.query.deployment.findFirst({
                where: and(
                  eq(deployment.appId, rule.appId),
                  inArray(deployment.service, rule.scopeServicesInclude),
                  gte(deployment.deployedAt, recentWindowStart),
                  lte(deployment.deployedAt, now),
                ),
                orderBy: [desc(deployment.deployedAt), desc(deployment.id)],
              })
            : null) ??
          (await tx.query.deployment.findFirst({
            where: and(
              eq(deployment.appId, rule.appId),
              gte(deployment.deployedAt, recentWindowStart),
              lte(deployment.deployedAt, now),
            ),
            orderBy: [desc(deployment.deployedAt), desc(deployment.id)],
          })) ??
          null;

        await tx
          .insert(notificationDelivery)
          .values(
            buildDeliveryRows(
              "alert.opened",
              rule,
              appName,
              this.config.appBaseUrl,
              openedIncident.incident.id,
              signal.entityType,
              signal.entityId,
              signal.entityName,
              signal.value,
              windowStartAt,
              windowEndAt,
              destinations,
              now,
              recentDeployment,
            ),
          );
      }
    });
  }

  private async renotifyIncident(
    rule: typeof alertRule.$inferSelect,
    incident: SharedIncidentRow,
    value: number | null,
    windowStartAt: Date,
    windowEndAt: Date,
    destinations: Array<typeof alertRuleDestination.$inferSelect>,
    appName: string,
  ) {
    const now = new Date();
    const shouldRenotify =
      rule.renotifyMinutes &&
      (!incident.lastNotifiedAt ||
        now.getTime() - incident.lastNotifiedAt.getTime() >=
          rule.renotifyMinutes * 60_000);

    await this.db.transaction(async (tx) => {
      if (!(await this.lockRule(tx, rule))) return;
      await this.incidentService.touchIncident(
        {
          id: incident.id,
          appId: incident.appId,
          lastObservedAt: windowEndAt,
          lastObservedValue: value,
          lastNotifiedAt: shouldRenotify ? now : incident.lastNotifiedAt,
          renotifyCount: shouldRenotify
            ? incident.renotifyCount + 1
            : incident.renotifyCount,
          eventType: shouldRenotify ? "alert.fired" : undefined,
          eventMetadata: shouldRenotify
            ? buildAlertEventMetadata(windowStartAt, windowEndAt, value)
            : undefined,
        },
        tx,
      );

      await tx
        .update(alertRule)
        .set({
          lastTriggeredAt: now,
          lastEvaluatedAt: now,
        })
        .where(eq(alertRule.id, rule.id));

      if (shouldRenotify && destinations.length > 0) {
        await tx
          .insert(notificationDelivery)
          .values(
            buildDeliveryRows(
              "alert.renotified",
              rule,
              appName,
              this.config.appBaseUrl,
              incident.id,
              incident.entityType,
              incident.entityId,
              incident.entityName,
              value,
              windowStartAt,
              windowEndAt,
              destinations,
              now,
            ),
          );
      }
    });
  }

  private async resolveIncident(
    rule: typeof alertRule.$inferSelect,
    incident: SharedIncidentRow,
    value: number | null,
    windowStartAt: Date,
    windowEndAt: Date,
    destinations: Array<typeof alertRuleDestination.$inferSelect>,
    appName: string,
  ) {
    const now = new Date();

    await this.db.transaction(async (tx) => {
      if (!(await this.lockRule(tx, rule))) return;
      await this.incidentService.resolveOpenIncidentBySourceKey(
        {
          appId: rule.appId,
          sourceKey: incident.sourceKey,
          now,
          metadata: buildAlertEventMetadata(windowStartAt, windowEndAt, value),
          lastObservedValue: value,
        },
        tx,
      );

      await tx
        .update(alertRule)
        .set({
          lastResolvedAt: now,
          lastEvaluatedAt: now,
        })
        .where(eq(alertRule.id, rule.id));

      if (destinations.length > 0) {
        await tx
          .insert(notificationDelivery)
          .values(
            buildDeliveryRows(
              "alert.resolved",
              rule,
              appName,
              this.config.appBaseUrl,
              incident.id,
              incident.entityType,
              incident.entityId,
              incident.entityName,
              value,
              windowStartAt,
              windowEndAt,
              destinations,
              now,
            ),
          );
      }
    });
  }

  private async finishRuleEvaluation(
    rule: typeof alertRule.$inferSelect,
    nextEvaluationAt: Date,
  ) {
    await this.db
      .update(alertRule)
      .set({
        lastEvaluatedAt: new Date(),
        nextEvaluationAt,
        evaluationLeaseToken: null,
        evaluationLeaseExpiresAt: null,
      })
      .where(
        and(
          eq(alertRule.id, rule.id),
          eq(alertRule.evaluationLeaseToken, rule.evaluationLeaseToken!),
        ),
      );
  }

  private async queryRuleSignals(
    rule: typeof alertRule.$inferSelect,
    windowStartAt: Date,
    windowEndAt: Date,
  ): Promise<EvaluatedSignal[]> {
    const metric = rule;
    if (!metric.metricName || !metric.metricAggregation) return [];
    const containers = metric.metricName === "container.cpu.utilization";
    const rows = await queryMetric(this.clickhouse, {
      appId: rule.appId,
      name: metric.metricName,
      aggregation: metric.metricAggregation as MetricAggregation,
      start: windowStartAt,
      end: windowEndAt,
      groupBy: containers ? "container" : "none",
      scope: {
        services: {
          include: rule.scopeServicesInclude,
          exclude: rule.scopeServicesExclude,
        },
        environments: {
          include: rule.scopeEnvironmentsInclude,
          exclude: rule.scopeEnvironmentsExclude,
        },
        scopes: {
          include: rule.scopeScopesInclude,
          exclude: rule.scopeScopesExclude,
        },
        spanNames: {
          include: rule.scopeSpanNamesInclude,
          exclude: rule.scopeSpanNamesExclude,
        },
        containerNames: {
          include: rule.scopeContainerNamesInclude,
          exclude: rule.scopeContainerNamesExclude,
        },
      },
      attributes: rule.metricAttributeFilters,
    });
    if (!rows.length)
      return [
        {
          entityType: "app",
          entityId: rule.appId,
          entityName: null,
          status: "no_data",
        },
      ];
    return rows.map((row) => ({
      entityType: containers ? ("container" as const) : ("app" as const),
      entityId: containers ? row.group_key : rule.appId,
      entityName: containers ? row.group_key : null,
      status: row.value === null ? ("no_data" as const) : ("ok" as const),
      value: row.value ?? 0,
    }));
  }
}

type AlertRuleRow = typeof alertRule.$inferSelect;
type SharedIncidentRow = typeof incident.$inferSelect;
type AlertRuleDestinationRow = typeof alertRuleDestination.$inferSelect;
type AlertEventName = "alert.opened" | "alert.renotified" | "alert.resolved";
type AlertEntityType = SharedIncidentRow["entityType"];
type EvaluatedSignal =
  | {
      entityType: AlertEntityType;
      entityId: string;
      entityName: string | null;
      status: "ok";
      value: number;
    }
  | {
      entityType: AlertEntityType;
      entityId: string;
      entityName: string | null;
      status: "no_data";
    };

const compareValues = (
  value: number,
  comparator: "gt" | "gte" | "lt" | "lte",
  threshold: number,
) => {
  switch (comparator) {
    case "gt":
      return value > threshold;
    case "gte":
      return value >= threshold;
    case "lt":
      return value < threshold;
    case "lte":
      return value <= threshold;
  }
};

const buildPayload = (
  eventType: AlertEventName,
  rule: AlertRuleRow,
  appName: string,
  appBaseUrl: string,
  incidentId: string,
  entityType: AlertEntityType,
  entityId: string,
  entityName: string | null,
  value: number | null,
  windowStartAt: Date,
  windowEndAt: Date,
  recentDeployment?: typeof deployment.$inferSelect | null,
) => ({
  type: eventType,
  timestamp: new Date().toISOString(),
  app: {
    id: rule.appId,
    name: appName,
  },
  rule: {
    id: rule.id,
    name: rule.name,

    metricName: rule.metricName,
    metricAggregation: rule.metricAggregation,
    metricUnit: rule.metricUnit,
    comparator: rule.comparator,
    threshold: rule.threshold,
    windowMinutes: rule.windowMinutes,
  },
  incident: {
    id: incidentId,
    url: buildIncidentUrl(appBaseUrl, rule.appId, incidentId),
    entity: {
      type: entityType,
      id: entityId,
      name: entityName,
    },
  },
  evaluation: {
    windowStartAt: windowStartAt.toISOString(),
    windowEndAt: windowEndAt.toISOString(),
    observedValue: value,
  },
  ...(recentDeployment
    ? {
        recentDeployment: {
          id: recentDeployment.id,
          service: recentDeployment.service,
          environment: recentDeployment.environment,
          version: recentDeployment.version,
          commitSha: recentDeployment.commitSha,
          author: recentDeployment.author,
          deployedAt: recentDeployment.deployedAt.toISOString(),
          url: buildDeploymentUrl(appBaseUrl, rule.appId, recentDeployment.id),
        },
      }
    : {}),
});

const buildDeliveryRows = (
  eventType: AlertEventName,
  rule: AlertRuleRow,
  appName: string,
  appBaseUrl: string,
  incidentId: string,
  entityType: AlertEntityType,
  entityId: string,
  entityName: string | null,
  value: number | null,
  windowStartAt: Date,
  windowEndAt: Date,
  destinations: AlertRuleDestinationRow[],
  now: Date,
  recentDeployment?: typeof deployment.$inferSelect | null,
) =>
  destinations.map((destination) => ({
    id: genId("ntdl"),
    appId: rule.appId,
    destinationId: destination.destinationId,
    incidentId,
    sourceKind: "alert" as const,
    sourceId: rule.id,
    eventType,
    payload: buildPayload(
      eventType,
      rule,
      appName,
      appBaseUrl,
      incidentId,
      entityType,
      entityId,
      entityName,
      value,
      windowStartAt,
      windowEndAt,
      recentDeployment,
    ),
    status: "pending" as const,
    nextAttemptAt: now,
  }));

const buildEntityKey = (entityType: AlertEntityType, entityId: string) =>
  `${entityType}:${entityId}`;
const buildAlertSourceKey = (
  ruleId: string,
  entityType: AlertEntityType,
  entityId: string,
) => `alert:${ruleId}:${entityType}:${entityId}`;
const buildIncidentUrl = (
  appBaseUrl: string,
  appId: string,
  incidentId: string,
) =>
  new URL(
    `/a/${encodeURIComponent(appId)}/incidents/${encodeURIComponent(incidentId)}`,
    appBaseUrl,
  ).toString();
const buildDeploymentUrl = (
  appBaseUrl: string,
  appId: string,
  deploymentId: string,
) =>
  new URL(
    `/a/${encodeURIComponent(appId)}/deployments/${encodeURIComponent(deploymentId)}`,
    appBaseUrl,
  ).toString();

const buildAlertIncidentSnapshot = (
  rule: AlertRuleRow,
  appName: string,
  entityType: AlertEntityType,
  entityId: string,
  entityName: string | null,
) => ({
  appName,
  ruleId: rule.id,
  ruleName: rule.name,

  comparator: rule.comparator,
  threshold: rule.threshold,
  windowMinutes: rule.windowMinutes,
  renotifyMinutes: rule.renotifyMinutes,
  entityType,
  entityId,
  entityName,
});

const buildAlertEventMetadata = (
  windowStartAt: Date,
  windowEndAt: Date,
  value: number | null,
) => ({
  windowStartAt: windowStartAt.toISOString(),
  windowEndAt: windowEndAt.toISOString(),
  observedValue: value,
});

export { ThresholdAlertWorker };
