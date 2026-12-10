import type { DB } from "@repo/db";
import {
  billingStatusHasAccess,
  createGetCurrentSubscription,
  isPaymentGraceActive,
} from "../../billing/shared";

const createHasHeartbeatBillingAccess =
  ({ db }: { db: DB }) =>
  async (appId: string) => {
    const app = await db.query.app.findFirst({
      columns: { organizationId: true },
      where: (app, { eq }) => eq(app.id, appId),
    });
    if (!app) return false;
    const [organization, subscription] = await Promise.all([
      db.query.organization.findFirst({
        columns: { billingStatus: true },
        where: (organization, { eq }) =>
          eq(organization.id, app.organizationId),
      }),
      createGetCurrentSubscription({ db })(app.organizationId),
    ]);
    const status = subscription?.status ?? organization?.billingStatus;
    const trialEnd = subscription?.trialEnd ?? subscription?.periodEnd;
    return (
      (billingStatusHasAccess(status) &&
        (status !== "trialing" ||
          (trialEnd != null && trialEnd.getTime() > Date.now()))) ||
      isPaymentGraceActive(status, subscription?.paymentGraceEnd)
    );
  };

export { createHasHeartbeatBillingAccess };
