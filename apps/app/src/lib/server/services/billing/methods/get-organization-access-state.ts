import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { organization } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { eq } from "drizzle-orm";

import type { createGetCurrentSubscription } from "../shared";
import { billingStatusHasAccess, isPaymentGraceActive } from "../shared";

const createGetOrganizationAccessState =
  ({
    db,
    logger,
    getCurrentSubscription,
    reconcileSubscriptions,
  }: {
    db: DB;
    logger: Logger;
    getCurrentSubscription: ReturnType<typeof createGetCurrentSubscription>;
    reconcileSubscriptions?: (context: {
      organizationId: string;
    }) => Promise<void>;
  }) =>
  async (context: { organizationId: string }) => {
    try {
      let [currentOrganization, currentSubscription] = await Promise.all([
        db.query.organization.findFirst({
          where: eq(organization.id, context.organizationId),
        }),
        getCurrentSubscription(context.organizationId),
      ]);

      if (
        reconcileSubscriptions &&
        currentSubscription?.status === "trialing" &&
        currentSubscription.trialEnd &&
        currentSubscription.trialEnd.getTime() <= Date.now() &&
        (!currentSubscription.updatedAt ||
          currentSubscription.updatedAt.getTime() < Date.now() - 5 * 60_000)
      ) {
        try {
          await reconcileSubscriptions(context);
        } catch (error) {
          // Reconciliation logs the cause. Preserve recovery routes using the
          // last known state without granting access to an unverified plan.
          recordError(error);
        }
        [currentOrganization, currentSubscription] = await Promise.all([
          db.query.organization.findFirst({
            where: eq(organization.id, context.organizationId),
          }),
          getCurrentSubscription(context.organizationId),
        ]);
      }

      const billingStatus =
        currentSubscription?.status ?? currentOrganization?.billingStatus;
      const trialExpired =
        currentSubscription?.trialEnd instanceof Date &&
        currentSubscription.trialEnd.getTime() <= Date.now() &&
        billingStatus === "trialing";

      return ok({
        hasAccess:
          (billingStatusHasAccess(billingStatus) && !trialExpired) ||
          isPaymentGraceActive(
            billingStatus,
            currentSubscription?.paymentGraceEnd,
          ),
        billingStatus,
        trialExpired,
        subscription: currentSubscription,
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getOrganizationAccessState: failed to check billing access",
        error as Error,
      );
      return err("Failed to check billing access.");
    }
  };

export { createGetOrganizationAccessState };
