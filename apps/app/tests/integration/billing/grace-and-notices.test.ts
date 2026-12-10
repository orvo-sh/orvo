import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import type Stripe from "stripe";
import { eq, type DB } from "@repo/db";
import {
  app,
  member,
  organization,
  subscription,
  heartbeatMonitor,
  user,
} from "@repo/db/schema";
import {
  createGetCurrentSubscription,
  createSyncStripeSubscriptionState,
} from "$lib/server/services/billing/shared";
import { createGetOrganizationAccessState } from "$lib/server/services/billing/methods/get-organization-access-state";
import { createEvaluateDueMonitors } from "$lib/server/services/heartbeat/methods/evaluate-due-monitors";
import { createCompleteBillingFlow } from "$lib/server/services/billing/methods/complete-billing-flow";
import { createReconcileSubscriptions } from "$lib/server/services/billing/methods/reconcile-subscriptions";
import { createSendBillingNotices } from "$lib/server/services/billing/methods/send-billing-notices";
import {
  applyPostgresMigrations,
  createOrganization,
  createTestLogger,
  getTestDb,
  startPostgresContainer,
  stopPostgresContainer,
  truncatePostgresTables,
} from "../../helpers";

describe("billing grace and service notices", () => {
  let container: Awaited<ReturnType<typeof startPostgresContainer>>;
  let db: DB;
  const logger = createTestLogger();
  const sendEmail = vi.fn();
  const invoices = vi.fn();
  const now = Math.floor(Date.now() / 1000);
  const invoice = {
    id: "in_renewal",
    created: now,
    due_date: null,
    amount_remaining: 4900,
  };
  const current = (status = "past_due") =>
    ({
      id: "sub_stripe",
      customer: "cus_test",
      status,
      trial_start: now - 30 * 86400,
      trial_end: now - 16 * 86400,
      cancel_at_period_end: false,
      cancel_at: null,
      canceled_at: null,
      ended_at: null,
      schedule: null,
      items: {
        data: [
          {
            current_period_start: now,
            current_period_end: now + 30 * 86400,
            quantity: 1,
            price: { id: "price_pro", recurring: { interval: "month" } },
          },
        ],
      },
    }) as Stripe.Subscription;
  const sync = () =>
    createSyncStripeSubscriptionState({
      db,
      stripe: { invoices: { list: invoices } } as never,
      logger,
      config: { trialDays: 14 },
    });
  const notify = () =>
    createSendBillingNotices({
      db,
      email: { sendEmail } as never,
      logger: logger as never,
      appBaseUrl: "https://orvo.test",
    })();
  const access = () =>
    createGetOrganizationAccessState({
      db,
      logger: logger as never,
      getCurrentSubscription: createGetCurrentSubscription({ db }),
    })({ organizationId: "org_billing" });

  beforeAll(async () => {
    container = await startPostgresContainer();
    db = getTestDb(container.getConnectionUri());
    await applyPostgresMigrations(db);
  });
  afterAll(async () => {
    if (container) await stopPostgresContainer(container);
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    sendEmail.mockResolvedValue("email_test");
    await truncatePostgresTables(db, [
      "organization",
      "subscription",
      '"user"',
    ]);
    await createOrganization(db, {
      id: "org_billing",
      name: "<Billing & team>",
      slug: "billing",
      billingPlan: "pro",
      billingStatus: "active",
    });
    await db.insert(user).values([
      {
        id: "usr_owner",
        name: "Owner",
        email: "owner@orvo.test",
        emailVerified: true,
      },
      {
        id: "usr_member",
        name: "Member",
        email: "member@orvo.test",
        emailVerified: true,
      },
    ]);
    await db.insert(member).values([
      {
        id: "m_owner",
        organizationId: "org_billing",
        userId: "usr_owner",
        role: "owner",
        createdAt: new Date(),
      },
      {
        id: "m_member",
        organizationId: "org_billing",
        userId: "usr_member",
        role: "member",
        createdAt: new Date(),
      },
    ]);
    await db.insert(app).values({
      id: "app_billing",
      name: "Billing",
      organizationId: "org_billing",
    });
    invoices.mockImplementation((input) =>
      input.status === "open"
        ? Promise.resolve({ data: [invoice] })
        : {
            async *[Symbol.asyncIterator]() {
              yield { amount_paid: 4900, created: now - 30 * 86400 };
            },
          },
    );
  });

  test("paid renewal gets a fixed deadline, one notice per owner, suspension, and recovery", async () => {
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: current(),
    });
    const saved = await createGetCurrentSubscription({ db })("org_billing");
    expect(saved?.paymentGraceEnd).toEqual(new Date((now + 7 * 86400) * 1000));
    expect(await access()).toMatchObject({
      success: true,
      data: { hasAccess: true, trialExpired: false },
    });
    await Promise.all([notify(), notify()]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0]![0]).toMatchObject({
      to: "owner@orvo.test",
      template: "billing-grace-started",
      props: {
        organizationName: "&lt;Billing &amp; team&gt;",
        billingUrl: "https://orvo.test/a/app_billing/settings/billing",
      },
    });
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: current(),
    });
    expect(
      (await createGetCurrentSubscription({ db })("org_billing"))
        ?.paymentGraceEnd,
    ).toEqual(saved!.paymentGraceEnd);
    await db
      .update(subscription)
      .set({ paymentGraceEnd: new Date(Date.now() + 3600_000) })
      .where(eq(subscription.id, saved!.id));
    await notify();
    expect(sendEmail.mock.calls.at(-1)![0].template).toBe(
      "billing-grace-ending",
    );
    await db
      .update(subscription)
      .set({ paymentGraceEnd: new Date(Date.now() - 1) })
      .where(eq(subscription.id, saved!.id));
    expect(await access()).toMatchObject({
      success: true,
      data: { hasAccess: false },
    });
    await notify();
    await notify();
    expect(sendEmail.mock.calls.at(-1)![0].template).toBe(
      "billing-service-suspended",
    );
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: current("active"),
    });
    expect(await access()).toMatchObject({
      success: true,
      data: { hasAccess: true },
    });
    await notify();
    await notify();
    expect(sendEmail.mock.calls.at(-1)![0].template).toBe(
      "billing-service-restored",
    );
    expect(sendEmail).toHaveBeenCalledTimes(4);
  });

  test("checkout return reconciles a paid subscription after trial cancellation without a webhook", async () => {
    await db
      .update(organization)
      .set({ stripeCustomerId: "cus_test" })
      .where(eq(organization.id, "org_billing"));
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: {
        ...current("canceled"),
        id: "sub_old",
        ended_at: now,
      },
    });
    const paid = {
      ...current("active"),
      metadata: { referenceId: "org_billing" },
    };
    const stripe = {
      subscriptions: {
        list: () => ({
          async *[Symbol.asyncIterator]() {
            yield paid;
          },
        }),
      },
    };
    const getCurrentSubscription = createGetCurrentSubscription({ db });
    const reconcileSubscriptions = createReconcileSubscriptions({
      db,
      stripe: stripe as never,
      logger: logger as never,
      config: { proPriceId: "price_pro" },
      getCurrentSubscription,
      syncStripeSubscriptionState: sync(),
    });
    const complete = createCompleteBillingFlow({
      db,
      stripe: stripe as never,
      logger: logger as never,
      isOrganizationOwner: async () => true,
      getCurrentSubscription,
      reconcileSubscriptions,
    });
    expect(
      await complete(
        { appId: "app_billing", returnPath: "/a/app_billing/overview" },
        {
          organizationId: "org_billing",
          userId: "usr_owner",
          origin: "https://orvo.test",
        },
      ),
    ).toEqual({
      success: true,
      data: { url: "https://orvo.test/a/app_billing/overview" },
    });
    expect((await getCurrentSubscription("org_billing"))?.status).toBe(
      "active",
    );
    expect(await access()).toMatchObject({
      success: true,
      data: { hasAccess: true },
    });
  });

  test("suspended billing does not trigger false missed-heartbeat alerts", async () => {
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: current(),
    });
    await db
      .update(subscription)
      .set({ paymentGraceEnd: new Date(Date.now() - 1) });
    await db.insert(heartbeatMonitor).values({
      id: "hb_billing",
      appId: "app_billing",
      name: "API",
      token: "billing-secret",
      expectedEverySeconds: 60,
      graceSeconds: 30,
      status: "healthy",
      lastCheckInAt: new Date(Date.now() - 3600_000),
    });
    const openHeartbeatIncident = vi.fn().mockResolvedValue(null);
    const evaluate = createEvaluateDueMonitors({
      db,
      logger: logger as never,
      openHeartbeatIncident,
      insertHeartbeatDeliveries: vi.fn(),
    });
    expect(await evaluate()).toMatchObject({
      success: true,
      data: { updated: 0 },
    });
    expect(openHeartbeatIncident).not.toHaveBeenCalled();
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: current("active"),
    });
    expect(await evaluate()).toMatchObject({
      success: true,
      data: { updated: 1 },
    });
    expect(openHeartbeatIncident).toHaveBeenCalledTimes(1);
  });

  test("first failed payment gets no grace", async () => {
    invoices.mockImplementation((input) =>
      input.status === "open"
        ? Promise.resolve({ data: [invoice] })
        : { async *[Symbol.asyncIterator]() {} },
    );
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: current(),
    });
    expect(
      (await createGetCurrentSubscription({ db })("org_billing"))
        ?.paymentGraceEnd,
    ).toBeNull();
    expect(await access()).toMatchObject({
      success: true,
      data: { hasAccess: false },
    });
    await notify();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("failed email delivery retries with the same idempotency key", async () => {
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: current(),
    });
    sendEmail.mockRejectedValueOnce(
      new Error("Provider temporarily unavailable"),
    );
    await notify();
    expect((await db.query.billingEmail.findFirst())?.sentAt).toBeNull();
    await notify();
    await notify();
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail.mock.calls[0]![0].idempotencyKey).toBe(
      sendEmail.mock.calls[1]![0].idempotencyKey,
    );
    expect((await db.query.billingEmail.findFirst())?.sentAt).toBeInstanceOf(
      Date,
    );
  });

  test("trial lifecycle notices and expiry are durable without Stripe webhooks", async () => {
    const trial = {
      ...current("trialing"),
      trial_start: now,
      trial_end: now + 14 * 86400,
    };
    await sync()({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: trial,
    });
    await notify();
    await notify();
    expect(sendEmail.mock.calls.at(-1)![0].template).toBe(
      "billing-trial-started",
    );
    await db
      .update(subscription)
      .set({ trialEnd: new Date(Date.now() + 2 * 86400_000) });
    await notify();
    await notify();
    expect(sendEmail.mock.calls.at(-1)![0].template).toBe(
      "billing-trial-will-end",
    );
    await db.update(subscription).set({ trialEnd: new Date(Date.now() - 1) });
    expect(await access()).toMatchObject({
      success: true,
      data: { hasAccess: false },
    });
    await notify();
    await notify();
    expect(sendEmail.mock.calls.at(-1)![0].template).toBe(
      "billing-trial-expired",
    );
    expect(sendEmail).toHaveBeenCalledTimes(3);
  });
});
