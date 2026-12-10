import { createHash } from "node:crypto";
import { recordError } from "$lib/instrumentation";
import type { Email, EmailInput } from "$lib/server/email";
import type { DB } from "@repo/db";
import { billingEmail, member, subscription, user } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { genId } from "@repo/utils";
import { and, eq, like, sql } from "drizzle-orm";

const getBillingNotice = (
  current: {
    status: string;
    trialStart: Date | null;
    trialEnd: Date | null;
    endedAt: Date | null;
    periodStart: Date | null;
    paymentGraceEnd: Date | null;
    paymentGraceInvoiceId: string | null;
  },
  now = Date.now(),
) => {
  if (current.status === "trialing" && current.trialEnd) {
    if (current.trialEnd.getTime() <= now)
      return {
        kind: "billing-trial-expired",
        key: "trial-expired",
        deadline: current.trialEnd,
      } as const;
    if (current.trialEnd.getTime() - now <= 3 * 86_400_000)
      return {
        kind: "billing-trial-will-end",
        key: "trial-ending",
        deadline: current.trialEnd,
      } as const;
    if (current.trialStart && now - current.trialStart.getTime() < 86_400_000)
      return {
        kind: "billing-trial-started",
        key: "trial-started",
        deadline: current.trialEnd,
      } as const;
  }
  if (
    current.status === "canceled" &&
    current.trialEnd &&
    current.endedAt &&
    current.endedAt <= current.trialEnd &&
    !current.paymentGraceEnd
  ) {
    return {
      kind: "billing-trial-expired",
      key: "trial-expired",
      deadline: current.endedAt,
    } as const;
  }
  if (current.paymentGraceEnd && current.paymentGraceInvoiceId) {
    const cycle = current.paymentGraceInvoiceId;
    if (current.status === "active")
      return {
        kind: "billing-service-restored",
        key: `restored:${cycle}`,
        deadline: current.paymentGraceEnd,
      } as const;
    if (["past_due", "unpaid", "canceled", "paused"].includes(current.status)) {
      if (
        current.status !== "past_due" ||
        current.paymentGraceEnd.getTime() <= now
      )
        return {
          kind: "billing-service-suspended",
          key: `suspended:${cycle}`,
          deadline: current.paymentGraceEnd,
        } as const;
      if (current.paymentGraceEnd.getTime() - now <= 86_400_000)
        return {
          kind: "billing-grace-ending",
          key: `grace-ending:${cycle}`,
          deadline: current.paymentGraceEnd,
        } as const;
      return {
        kind: "billing-grace-started",
        key: `grace-started:${cycle}`,
        deadline: current.paymentGraceEnd,
      } as const;
    }
  }
  if (
    current.status === "active" &&
    current.periodStart &&
    now - current.periodStart.getTime() < 86_400_000
  ) {
    return {
      kind: "billing-subscription-completed",
      key: "subscription-started",
      deadline: current.periodStart,
    } as const;
  }
  return null;
};

const subjects = {
  "billing-trial-started": "Your Orvo trial has started",
  "billing-trial-will-end": "Your Orvo trial ends in 3 days or less",
  "billing-trial-expired": "Your Orvo trial has ended",
  "billing-subscription-completed": "Your Orvo subscription is active",
  "billing-grace-started":
    "Your Orvo monitoring continues during the billing grace period",
  "billing-grace-ending": "Your Orvo monitoring pauses within 24 hours",
  "billing-service-suspended": "Your Orvo monitoring is paused",
  "billing-service-restored": "Your Orvo monitoring is restored",
};

const createSendBillingNotices =
  ({
    db,
    email,
    logger,
    appBaseUrl,
  }: {
    db: DB;
    email: Email;
    logger: Logger;
    appBaseUrl: string;
  }) =>
  async (context?: { organizationId: string }) => {
    const organizations = await db.query.organization.findMany({
      where: context
        ? (organization, { eq }) => eq(organization.id, context.organizationId)
        : undefined,
    });
    let sent = 0;
    for (const organization of organizations) {
      try {
        const subscriptions = await db.query.subscription.findMany({
          where: eq(subscription.referenceId, organization.id),
        });
        const current =
          subscriptions.find((row) =>
            [
              "active",
              "trialing",
              "past_due",
              "unpaid",
              "paused",
              "incomplete",
            ].includes(row.status),
          ) ??
          subscriptions.sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
          )[0];
        if (!current) continue;
        const notice = getBillingNotice(current);
        if (!notice) continue;
        if (
          notice.kind === "billing-subscription-completed" &&
          (Math.abs(
            current.createdAt.getTime() - (current.periodStart?.getTime() ?? 0),
          ) > 86_400_000 ||
            (await db.query.billingEmail.findFirst({
              where: and(
                eq(billingEmail.subscriptionId, current.id),
                like(billingEmail.eventKey, "restored:%"),
              ),
            })))
        )
          continue;
        const app = await db.query.app.findFirst({
          where: (app, { eq }) => eq(app.organizationId, organization.id),
        });
        const billingUrl = new URL(
          app ? `/a/${app.id}/settings/billing` : "/organizations/plan",
          appBaseUrl,
        ).toString();
        const owners = await db
          .select({ id: user.id, email: user.email })
          .from(member)
          .innerJoin(user, eq(user.id, member.userId))
          .where(
            and(
              eq(member.organizationId, organization.id),
              eq(member.role, "owner"),
              eq(user.emailVerified, true),
            ),
          );
        for (const owner of owners) {
          await db
            .insert(billingEmail)
            .values({
              id: genId("bemail"),
              subscriptionId: current.id,
              userId: owner.id,
              eventKey: notice.key,
            })
            .onConflictDoNothing();
          await db.transaction(async (tx) => {
            const key = createHash("sha256")
              .update(`${current.id}:${owner.id}:${notice.key}`)
              .digest("hex");
            await tx.execute(
              sql`select pg_advisory_xact_lock(hashtext(${`billing-email:${key}`}))`,
            );
            const receipt = await tx.query.billingEmail.findFirst({
              where: and(
                eq(billingEmail.subscriptionId, current.id),
                eq(billingEmail.userId, owner.id),
                eq(billingEmail.eventKey, notice.key),
              ),
            });
            if (!receipt || receipt.sentAt) return;
            // Do not send a stale suspension warning after a concurrent recovery.
            const latest = await tx.query.subscription.findFirst({
              where: eq(subscription.id, current.id),
            });
            if (!latest || getBillingNotice(latest)?.key !== notice.key) return;
            const escape = (value: string) =>
              value
                .replaceAll("&", "&amp;")
                .replaceAll('"', "&quot;")
                .replaceAll("<", "&lt;")
                .replaceAll(">", "&gt;");
            const props = {
              organizationName: escape(organization.name),
              billingUrl: escape(billingUrl),
              deadline:
                notice.deadline.toLocaleString("en-GB", {
                  timeZone: "UTC",
                  dateStyle: "long",
                  timeStyle: "short",
                }) + " UTC",
            };
            await email.sendEmail({
              to: owner.email,
              idempotencyKey: `billing-${key}`,
              subject: subjects[notice.kind],
              template: notice.kind,
              props,
            } satisfies EmailInput);
            await tx
              .update(billingEmail)
              .set({ sentAt: new Date() })
              .where(eq(billingEmail.id, receipt.id));
            sent++;
          });
        }
        if (notice.kind === "billing-service-restored") {
          // Once every current owner has been notified, retire this grace cycle.
          // New owners must not receive recovery notices for old billing events.
          await db
            .update(subscription)
            .set({ paymentGraceEnd: null, paymentGraceInvoiceId: null })
            .where(
              and(
                eq(subscription.id, current.id),
                eq(subscription.status, "active"),
                eq(
                  subscription.paymentGraceInvoiceId,
                  current.paymentGraceInvoiceId!,
                ),
              ),
            );
        }
      } catch (error) {
        recordError(error);
        logger
          .child("BillingNotice", { organizationId: organization.id })
          .error(
            "sendBillingNotices: failed to deliver billing notice",
            error as Error,
          );
      }
    }
    if (sent > 0)
      logger.info("sendBillingNotices: billing notices delivered", {
        count: sent,
      });
  };

export { createSendBillingNotices, getBillingNotice };
