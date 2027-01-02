import { ResourceDeletionWorker } from "./resource-deletion-worker";
import { building } from "$app/environment";
import { createWorkerContainer } from "$lib/server/container";
import { getServerEnv } from "$lib/server/env";
import { context } from "@opentelemetry/api";
import { suppressTracing } from "@opentelemetry/core";
import { Logger } from "@repo/logger";
import { PgBoss } from "pg-boss";

import { DashboardDraftCleanupWorker } from "./dashboard-draft-cleanup-worker";
import { AlertRuleDraftCleanupWorker } from "./alert-rule-draft-cleanup-worker";
import { BillingMeterWorker } from "./billing-meter-worker";
import { BillingReconciliationWorker } from "./billing-reconciliation-worker";
import { HeartbeatWorker } from "./heartbeat-worker";
import { StatusPageWorker } from "./status-page-worker";
import { UsageThresholdWorker } from "./usage-threshold-worker";
import { UptimeWorker } from "./uptime-worker";
import { NotificationDeliveryWorker } from "./notification-delivery-worker";
import { ThresholdAlertWorker } from "./threshold-alert-worker";
import { SlackScoutWorker, type SlackScoutJob } from "./slack-scout-worker";
import { startWithRetry } from "./start-with-retry";
import { WorkerManager } from "./worker-manager";

const globalWorkers = globalThis as typeof globalThis & {
  __orvoWorkerManagerStartPromise?: Promise<void>;
  __orvoBoss?: PgBoss;
};

const ensureWorkersStarted = (logger: Logger) => {
  if (building) {
    return Promise.resolve();
  }

  if (!globalWorkers.__orvoWorkerManagerStartPromise) {
    globalWorkers.__orvoWorkerManagerStartPromise = startCloudWorkers(logger);
  }

  return globalWorkers.__orvoWorkerManagerStartPromise;
};

const startCloudWorkers = async (logger: Logger) => {
  const workerLogger = logger.child("WorkerRuntime");
  const container = createWorkerContainer(workerLogger);

  await startWithRetry({
    start: () => startWorkerManager(workerLogger, container),
    onRetry: async ({ attempt, delayMs, error }) => {
      workerLogger.error(
        `WorkerRuntime: worker startup failed (attempt ${attempt}), retrying in ${delayMs / 1_000}s`,
        error as Error,
      );
    },
  });

  if (container.billingService) {
    void container.billingService.reconcileSubscriptions().catch((error) => {
      workerLogger.error(
        "WorkerRuntime: initial billing reconciliation failed",
        error as Error,
      );
    });
  }
};

const startWorkerManager = async (
  workerLogger: Logger,
  container: ReturnType<typeof createWorkerContainer>,
) => {
  const { postgresUrl, origin } = getServerEnv();
  // A fresh pg-boss per attempt: a failed start leaves the old instance unusable.
  const boss = new PgBoss({
    connectionString: postgresUrl,
    migrate: true,
  });
  const manager = new WorkerManager(boss, workerLogger, [
    ...(container.billingService
      ? [
          new BillingMeterWorker(workerLogger, container.billingService),
          new BillingReconciliationWorker(
            workerLogger,
            container.billingService,
          ),
          new UsageThresholdWorker(workerLogger, container.billingService),
        ]
      : []),
    new ResourceDeletionWorker(workerLogger, container.organizationService),
    new AlertRuleDraftCleanupWorker(workerLogger, container.db),
    new DashboardDraftCleanupWorker(workerLogger, container.db),
    new HeartbeatWorker(workerLogger, container.heartbeatService),
    new UptimeWorker(workerLogger, container.uptimeService),
    new StatusPageWorker(workerLogger, container.statusPageService),
    new ThresholdAlertWorker(
      workerLogger,
      container.db,
      container.clickhouse,
      container.incidentService,
      {
        appBaseUrl: origin,
      },
    ),
    new NotificationDeliveryWorker(
      workerLogger,
      container.notificationDeliveryService,
    ),
    new SlackScoutWorker(workerLogger, container.slackIntegrationService),
  ]);

  try {
    await context.with(suppressTracing(context.active()), async () => {
      await manager.start();
    });
  } catch (error) {
    await boss.stop({ graceful: false }).catch(() => {});
    throw error;
  }
  globalWorkers.__orvoBoss = boss;
};

const enqueueSlackScoutRun = async (job: SlackScoutJob) => {
  // Wait briefly for a startup in progress, but never hang a webhook while it retries.
  await Promise.race([
    globalWorkers.__orvoWorkerManagerStartPromise,
    new Promise((resolve) => setTimeout(resolve, 2_000)),
  ]);
  const boss = globalWorkers.__orvoBoss;
  if (!boss) throw new Error("Slack Scout worker is not ready.");
  const singletonKey =
    job.kind === "message"
      ? `event:${job.eventId}`
      : `approval:${job.action.messageId}:${job.action.toolCallId}:${job.approved}`;
  return boss.send("slack-scout", job, {
    singletonKey,
    retryLimit: 3,
    retryDelay: 5,
  });
};

// Let running jobs finish (up to 20s); pg-boss fails whatever is left so it retries
// on the next instance.
const stopWorkers = async () => {
  await globalWorkers.__orvoBoss?.stop({ graceful: true, timeout: 20_000 });
};

export { enqueueSlackScoutRun, ensureWorkersStarted, stopWorkers };
