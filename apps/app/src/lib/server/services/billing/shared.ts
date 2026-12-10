import { PLANS } from "$lib/constants";
import type { DB } from "@repo/db";
import type { Logger } from "@repo/logger";
import {
  member,
  organization,
  organizationUsage,
  subscription,
} from "@repo/db/schema";
import { genId } from "@repo/utils";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import Stripe from "stripe";
import { createGetPaymentGrace } from "./methods/get-payment-grace";

const billingStatusesWithAccess = ["active", "trialing"] as const;

type BillingAccessStatus = (typeof billingStatusesWithAccess)[number];

const billingStatusHasAccess = (
  status: string | null | undefined,
): status is BillingAccessStatus =>
  typeof status === "string" &&
  (billingStatusesWithAccess as readonly string[]).includes(status);

const isPaymentGraceActive = (
  status: string | null | undefined,
  paymentGraceEnd: Date | null | undefined,
  now = Date.now(),
) =>
  status === "past_due" &&
  paymentGraceEnd != null &&
  paymentGraceEnd.getTime() > now;

const addDays = (date: Date, days: number) => {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
};

const readStripeSubscriptionPeriodStart = (
  stripeSubscription: Stripe.Subscription,
) => {
  const currentPeriodStarts = stripeSubscription.items.data
    .map((item) => item.current_period_start)
    .filter((value): value is number => typeof value === "number");

  return currentPeriodStarts.length > 0
    ? Math.min(...currentPeriodStarts)
    : null;
};

const readStripeSubscriptionPeriodEnd = (
  stripeSubscription: Stripe.Subscription,
) => {
  const currentPeriodEnds = stripeSubscription.items.data
    .map((item) => item.current_period_end)
    .filter((value): value is number => typeof value === "number");

  return currentPeriodEnds.length > 0 ? Math.max(...currentPeriodEnds) : null;
};

const readRedirectUrl = (result: unknown) => {
  if (typeof result !== "object" || result === null) {
    return null;
  }

  if ("url" in result && typeof result.url === "string") {
    return result.url;
  }

  if (
    "data" in result &&
    typeof result.data === "object" &&
    result.data !== null &&
    "url" in result.data &&
    typeof result.data.url === "string"
  ) {
    return result.data.url;
  }

  return null;
};

const createIsOrganizationOwner =
  ({ db }: { db: DB }) =>
  async (organizationId: string, userId: string) => {
    const currentMember = await db.query.member.findFirst({
      where: and(
        eq(member.organizationId, organizationId),
        eq(member.userId, userId),
      ),
    });

    return currentMember?.role === "owner";
  };

const createGetCurrentSubscription =
  ({ db }: { db: DB }) =>
  async (organizationId: string) => {
    const subscriptions = await db.query.subscription.findMany({
      where: eq(subscription.referenceId, organizationId),
      orderBy: [desc(subscription.periodEnd), desc(subscription.trialEnd)],
    });

    return (
      subscriptions.find((candidate) =>
        [
          "active",
          "trialing",
          "paused",
          "past_due",
          "unpaid",
          "incomplete",
        ].includes(candidate.status),
      ) ??
      subscriptions[0] ??
      null
    );
  };

const createSyncStripeSubscriptionState =
  ({
    db,
    config,
    logger,
    stripe,
  }: {
    db: DB;
    stripe: Stripe;
    config: { trialDays: number };
    logger: Pick<Logger, "info">;
  }) =>
  async (context: {
    organizationId: string;
    plan: "pro";
    stripeSubscription: Stripe.Subscription;
  }) => {
    const plan = PLANS.pro;

    const periodStart = readStripeSubscriptionPeriodStart(
      context.stripeSubscription,
    );
    const periodEnd = readStripeSubscriptionPeriodEnd(
      context.stripeSubscription,
    );
    const fallbackStart =
      context.stripeSubscription.trial_start ?? Math.floor(Date.now() / 1000);
    const fallbackEnd =
      context.stripeSubscription.trial_end ??
      addDays(new Date(), config.trialDays).getTime() / 1000;
    const stripeCustomer = context.stripeSubscription.customer;
    const stripeSchedule = context.stripeSubscription.schedule;
    const stripeSubscriptionValues = {
      plan: context.plan,
      referenceId: context.organizationId,
      trialStart: context.stripeSubscription.trial_start
        ? new Date(context.stripeSubscription.trial_start * 1000)
        : null,
      trialEnd: context.stripeSubscription.trial_end
        ? new Date(context.stripeSubscription.trial_end * 1000)
        : null,
      stripeCustomerId:
        typeof stripeCustomer === "string" ? stripeCustomer : stripeCustomer.id,
      stripeSubscriptionId: context.stripeSubscription.id,
      status: context.stripeSubscription.status,
      periodStart: periodStart ? new Date(periodStart * 1000) : null,
      periodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
      cancelAtPeriodEnd: context.stripeSubscription.cancel_at_period_end,
      cancelAt: context.stripeSubscription.cancel_at
        ? new Date(context.stripeSubscription.cancel_at * 1000)
        : null,
      canceledAt: context.stripeSubscription.canceled_at
        ? new Date(context.stripeSubscription.canceled_at * 1000)
        : null,
      endedAt: context.stripeSubscription.ended_at
        ? new Date(context.stripeSubscription.ended_at * 1000)
        : null,
      seats: context.stripeSubscription.items.data[0]?.quantity ?? null,
      billingInterval:
        context.stripeSubscription.items.data[0]?.price.recurring?.interval ??
        null,
      stripeScheduleId:
        typeof stripeSchedule === "string"
          ? stripeSchedule
          : (stripeSchedule?.id ?? null),
      updatedAt: new Date(),
    };

    const transition = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${context.organizationId}))`,
      );
      // A late provider event for a deleted organization must not recreate
      // subscription state. Deletion shares the advisory lock above.
      const existingOrganization = await tx.query.organization.findFirst({
        columns: { id: true },
        where: eq(organization.id, context.organizationId),
      });
      if (!existingOrganization) return null;

      const matchingSubscription = await tx.query.subscription.findFirst({
        where: and(
          eq(subscription.referenceId, context.organizationId),
          eq(subscription.stripeSubscriptionId, context.stripeSubscription.id),
        ),
      });
      const currentSubscription =
        matchingSubscription ??
        (await tx.query.subscription.findFirst({
          where: and(
            eq(subscription.referenceId, context.organizationId),
            inArray(subscription.status, [
              "active",
              "trialing",
              "paused",
              "past_due",
              "unpaid",
              "incomplete",
            ]),
          ),
        }));

      const paymentGrace = await createGetPaymentGrace({ stripe })(
        context.stripeSubscription,
        matchingSubscription ?? null,
      );
      const values = { ...stripeSubscriptionValues, ...paymentGrace };

      if (currentSubscription) {
        await tx
          .update(subscription)
          .set(values)
          .where(eq(subscription.id, currentSubscription.id));
      } else {
        await tx
          .insert(subscription)
          .values({
            id: genId("sub"),
            ...values,
          })
          .onConflictDoUpdate({
            target: subscription.stripeSubscriptionId,
            set: values,
          });
      }

      await tx
        .update(organization)
        .set({
          billingPlan: context.plan,
          stripeCustomerId: stripeSubscriptionValues.stripeCustomerId,
          billingStatus:
            context.stripeSubscription.status === "active"
              ? "active"
              : context.stripeSubscription.status === "trialing"
                ? "trialing"
                : "past_due",
        })
        .where(eq(organization.id, context.organizationId));

      const currentOrganizationUsage =
        await tx.query.organizationUsage.findFirst({
          columns: { currentPeriodStart: true },
          where: eq(organizationUsage.organizationId, context.organizationId),
        });
      const newPeriodStart = new Date((periodStart ?? fallbackStart) * 1000);
      const periodChanged =
        currentOrganizationUsage?.currentPeriodStart.getTime() !==
        newPeriodStart.getTime();

      const organizationUsageValues = {
        logsRetentionDays: plan.retentionDays.logs,
        tracesRetentionDays: plan.retentionDays.traces,
        metricsRetentionDays: plan.retentionDays.metrics,
        currentPeriodStart: newPeriodStart,
        currentPeriodEnd: new Date((periodEnd ?? fallbackEnd) * 1000),
        ingestLimitBytes: plan.ingestLimitBytes,
        chatCreditsIncluded: plan.chatCreditsIncluded,
      };

      if (currentOrganizationUsage) {
        await tx
          .update(organizationUsage)
          .set({
            ...organizationUsageValues,
            ...(periodChanged
              ? {
                  logsIngestedBytes: 0,
                  tracesIngestedBytes: 0,
                  metricsIngestedBytes: 0,
                  chatCreditsUsed: 0,
                  stripeIngestBytesReported: 0,
                  stripeChatCreditsReported: 0,
                  notified70At: null,
                  notified85At: null,
                  notified100At: null,
                }
              : {}),
          })
          .where(eq(organizationUsage.organizationId, context.organizationId));
      } else {
        await tx.insert(organizationUsage).values({
          id: genId("orgu"),
          organizationId: context.organizationId,
          ...organizationUsageValues,
        });
      }
      return {
        changed:
          !currentSubscription ||
          currentSubscription.stripeSubscriptionId !==
            stripeSubscriptionValues.stripeSubscriptionId ||
          currentSubscription.status !== stripeSubscriptionValues.status ||
          currentSubscription.cancelAtPeriodEnd !==
            stripeSubscriptionValues.cancelAtPeriodEnd ||
          currentSubscription.plan !== stripeSubscriptionValues.plan ||
          periodChanged,
        previousStatus: currentSubscription?.status ?? null,
        periodChanged,
      };
    });
    if (transition?.changed) {
      logger.info("syncStripeSubscriptionState: subscription state changed", {
        organizationId: context.organizationId,
        subscriptionId: context.stripeSubscription.id,
        status: context.stripeSubscription.status,
        previousStatus: transition.previousStatus,
        cancelAtPeriodEnd: context.stripeSubscription.cancel_at_period_end,
        periodChanged: transition.periodChanged,
      });
    }
  };

export {
  billingStatusHasAccess,
  isPaymentGraceActive,
  createGetCurrentSubscription,
  createIsOrganizationOwner,
  createSyncStripeSubscriptionState,
  readRedirectUrl,
};
