import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { notificationDelivery, notificationDestination } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { and, eq, sql } from "drizzle-orm";

import { genId } from "@repo/utils";
import { deliveryRetryMinutes } from "../shared";

const deliveryConcurrency = 5;
// Stop claiming before the next cron run; what is left stays due and goes first.
const runBudgetMs = 50_000;

const createProcessDueDeliveries =
  ({
    db,
    logger,
    sendToDestination,
  }: {
    db: DB;
    logger: Logger;
    sendToDestination: (
      destination: typeof notificationDestination.$inferSelect,
      payload: Record<string, unknown>,
      eventType: typeof notificationDelivery.$inferSelect.eventType,
      deliveryId: string,
    ) => Promise<{
      success: boolean;
      httpStatus: number | null;
      errorMessage: string | null;
    }>;
  }) =>
  async (limit = Infinity) => {
    try {
      const startedAt = Date.now();
      let claims = 0;
      let processed = 0;
      let succeeded = 0;
      let retried = 0;
      let failed = 0;

      const deliverUntilDone = async () => {
        while (claims < limit && Date.now() - startedAt < runBudgetMs) {
          claims += 1;
          const leaseToken = genId("ndlease");
          const [delivery] = await db
            .update(notificationDelivery)
            .set({
              leaseToken,
              leaseExpiresAt: new Date(Date.now() + 5 * 60_000),
            })
            .where(
              sql`${notificationDelivery.id} IN (
        SELECT id FROM notification_delivery
        WHERE status = 'pending' AND next_attempt_at <= now()
          AND EXISTS (SELECT 1 FROM app WHERE app.id = notification_delivery.app_id AND app.deletion_requested_at IS NULL)
          AND (lease_expires_at IS NULL OR lease_expires_at < now())
        ORDER BY next_attempt_at, id FOR UPDATE SKIP LOCKED LIMIT 1
      )`,
            )
            .returning();
          if (!delivery) return;
          processed += 1;
          const ownedDelivery = and(
            eq(notificationDelivery.id, delivery.id),
            eq(notificationDelivery.leaseToken, leaseToken),
          );
          const destination = await db.query.notificationDestination.findFirst({
            where: eq(notificationDestination.id, delivery.destinationId),
          });

          const now = new Date();
          const attemptNumber = delivery.attemptNumber + 1;

          if (!destination || !destination.isEnabled) {
            await db
              .update(notificationDelivery)
              .set({
                leaseToken: null,
                leaseExpiresAt: null,
                status: "failed",
                attemptNumber,
                lastAttemptAt: now,
                errorMessage: destination
                  ? "Destination is disabled."
                  : "Destination not found.",
              })
              .where(ownedDelivery);
            failed += 1;
            continue;
          }

          const result = await sendToDestination(
            destination,
            delivery.payload,
            delivery.eventType,
            delivery.id,
          );

          if (result.success) {
            await db
              .update(notificationDelivery)
              .set({
                leaseToken: null,
                leaseExpiresAt: null,
                status: "succeeded",
                attemptNumber,
                lastAttemptAt: now,
                deliveredAt: now,
                httpStatus: result.httpStatus,
                errorMessage: null,
              })
              .where(ownedDelivery);
            succeeded += 1;
            continue;
          }

          const retryMinutes = deliveryRetryMinutes[attemptNumber - 1] ?? null;

          await db
            .update(notificationDelivery)
            .set({
              leaseToken: null,
              leaseExpiresAt: null,
              status: retryMinutes === null ? "failed" : "pending",
              attemptNumber,
              nextAttemptAt:
                retryMinutes === null
                  ? now
                  : new Date(now.getTime() + retryMinutes * 60_000),
              lastAttemptAt: now,
              httpStatus: result.httpStatus,
              errorMessage: result.errorMessage,
            })
            .where(ownedDelivery);
          if (retryMinutes === null) {
            failed += 1;
          } else {
            retried += 1;
          }
        }
      };

      await Promise.all(
        Array.from({ length: deliveryConcurrency }, deliverUntilDone),
      );

      if (processed > 0) {
        const logSummary =
          failed > 0 || retried > 0 ? logger.warn : logger.info;
        logSummary("processDueDeliveries: notification deliveries processed", {
          processed,
          succeeded,
          retried,
          failed,
        });
      }

      return { processed };
    } catch (error) {
      recordError(error);
      logger.error(
        "processDueDeliveries: failed to process due notification deliveries",
        error as Error,
      );
      throw error;
    }
  };

export { createProcessDueDeliveries };
