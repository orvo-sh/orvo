import type { MemoryCache } from "@repo/cache";
import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import type Stripe from "stripe";

import {
  isPaymentGraceActive,
  type createGetCurrentSubscription,
} from "../shared";

const createGetBillingState =
  ({
    db,
    logger,
    stripe,
    getCurrentSubscription,
    isOrganizationOwner,
    paymentMethodCache,
  }: {
    db: DB;
    logger: Logger;
    stripe: Stripe;
    paymentMethodCache?: MemoryCache<boolean>;
    getCurrentSubscription: ReturnType<typeof createGetCurrentSubscription>;
    isOrganizationOwner: (
      organizationId: string,
      userId: string,
    ) => Promise<boolean>;
  }) =>
  async (context: { organizationId: string; userId?: string }) => {
    try {
      const [currentOrganization, currentSubscription] = await Promise.all([
        db.query.organization.findFirst({
          columns: {
            billingPlan: true,
            billingStatus: true,
            stripeCustomerId: true,
          },
          with: {
            usage: {
              columns: {
                createdAt: false,
                id: false,
                organizationId: false,
                updatedAt: false,
              },
            },
          },
          where: ({ id }, { eq }) => eq(id, context.organizationId),
        }),
        getCurrentSubscription(context.organizationId),
      ]);

      if (!currentOrganization) {
        return err("No organization found.");
      }

      const billingStatus =
        currentSubscription?.status ?? currentOrganization.billingStatus;
      const trialEnded =
        billingStatus === "canceled" &&
        currentSubscription?.trialEnd != null &&
        currentSubscription.trialEnd.getTime() <= Date.now() &&
        currentSubscription.endedAt?.getTime() ===
          currentSubscription.trialEnd.getTime();
      let hasPaymentMethod: boolean | null = null;
      const stripeCustomerId =
        currentOrganization.stripeCustomerId ??
        currentSubscription?.stripeCustomerId;

      if (billingStatus === "trialing") {
        if (!stripeCustomerId) {
          hasPaymentMethod = false;
        } else {
          try {
            const load = async () => {
              const paymentMethods = await stripe.paymentMethods.list({
                customer: stripeCustomerId,
                limit: 1,
              });
              return paymentMethods.data.length > 0;
            };
            hasPaymentMethod = paymentMethodCache
              ? await paymentMethodCache.getOrLoad(
                  `${context.organizationId}:${stripeCustomerId}`,
                  load,
                )
              : await load();
          } catch (error) {
            recordError(error);
            logger.error(
              "getBillingState: failed to check Stripe payment methods",
              error as Error,
            );
          }
        }
      }

      return ok({
        canManageBilling: context.userId
          ? await isOrganizationOwner(context.organizationId, context.userId)
          : false,
        billingPlan: currentOrganization.billingPlan,
        billingStatus,
        trialEnded,
        paymentGraceEnd: currentSubscription?.paymentGraceEnd ?? null,
        inPaymentGrace: isPaymentGraceActive(
          billingStatus,
          currentSubscription?.paymentGraceEnd,
        ),
        billingActionLabel:
          billingStatus === "canceled" || billingStatus === "incomplete_expired"
            ? trialEnded || billingStatus === "incomplete_expired"
              ? "Subscribe to Pro"
              : "Resubscribe"
            : billingStatus === "trialing"
              ? hasPaymentMethod
                ? "Update billing details"
                : "Add billing details"
              : "Update billing details",
        hasPaymentMethod,
        trialStart: currentSubscription?.trialStart ?? null,
        trialEnd: currentSubscription?.trialEnd ?? null,
        chatUsage: currentOrganization.usage
          ? {
              includedCredits: currentOrganization.usage.chatCreditsIncluded,
              usedCredits: currentOrganization.usage.chatCreditsUsed,
              remainingCredits: Math.max(
                0,
                currentOrganization.usage.chatCreditsIncluded -
                  currentOrganization.usage.chatCreditsUsed,
              ),
              periodEnd: currentOrganization.usage.currentPeriodEnd,
            }
          : null,
        ...currentOrganization.usage,
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getBillingState: failed to get billing state",
        error as Error,
      );
      return err("Failed to get billing state");
    }
  };

export { createGetBillingState };
