import { createStartFreeTrial } from "$lib/server/services/billing/methods/start-free-trial";
import { beforeEach, describe, expect, test, vi } from "vitest";

describe("createStartFreeTrial", () => {
  const createStripeCustomer = vi.fn();
  const retrieveCustomer = vi.fn();
  const updateCustomer = vi.fn();
  const createStripeSubscription = vi.fn();
  const listStripeSubscriptions = vi.fn();
  const syncStripeSubscriptionState = vi.fn();
  const deleteWhere = vi.fn();
  const updateWhere = vi.fn();
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  const tx = {
    execute: vi.fn(),
    query: {
      user: {
        findFirst: vi.fn().mockResolvedValue({ email: "owner@orvo.test" }),
      },
      organization: {
        findFirst: vi.fn(),
      },
      subscription: { findFirst: vi.fn() },
    },
    delete: vi.fn(() => ({ where: deleteWhere })),
    update: vi.fn(() => ({ set: updateSet })),
  };
  const db = {
    transaction: vi.fn((callback) => callback(tx)),
  };
  const startFreeTrial = createStartFreeTrial({
    db: db as never,
    logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
    stripe: {
      customers: {
        create: createStripeCustomer,
        retrieve: retrieveCustomer,
        update: updateCustomer,
      },
      subscriptions: {
        create: createStripeSubscription,
        list: listStripeSubscriptions,
      },
    } as never,
    config: {
      proPriceId: "price_pro",
      ingestOveragePriceId: "price_ingest",
      scoutOveragePriceId: "price_scout",
      trialDays: 14,
    },
    isOrganizationOwner: vi.fn().mockResolvedValue(true),
    syncStripeSubscriptionState,
  });
  const context = {
    organizationId: "org_billing",
    userId: "usr_owner",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    retrieveCustomer.mockResolvedValue({ email: "billing@orvo.test" });
    tx.query.subscription.findFirst.mockResolvedValue(undefined);
    tx.query.organization.findFirst.mockResolvedValue({
      id: "org_billing",
      name: "Billing organization",
      stripeCustomerId: "cus_billing",
    });
    listStripeSubscriptions.mockResolvedValue({ data: [] });
    createStripeCustomer.mockResolvedValue({ id: "cus_new" });
    createStripeSubscription.mockResolvedValue({
      id: "sub_direct",
      status: "trialing",
    });
    deleteWhere.mockResolvedValue(undefined);
    updateWhere.mockResolvedValue(undefined);
    syncStripeSubscriptionState.mockResolvedValue(undefined);
  });

  test("creates and synchronizes the Pro trial without Checkout", async () => {
    const result = await startFreeTrial({ plan: "pro" }, context);

    expect(result).toEqual({
      success: true,
      data: { id: "sub_direct" },
    });
    expect(createStripeCustomer).not.toHaveBeenCalled();
    expect(createStripeSubscription).toHaveBeenCalledWith(
      {
        customer: "cus_billing",
        items: [{ price: "price_pro" }],
        trial_period_days: 14,
        metadata: {
          userId: "usr_owner",
          referenceId: "org_billing",
        },
        trial_settings: {
          end_behavior: {
            missing_payment_method: "cancel",
          },
        },
      },
      { idempotencyKey: "orvo-subscription-trial-org_billing" },
    );
    expect(syncStripeSubscriptionState).toHaveBeenCalledWith({
      organizationId: "org_billing",
      plan: "pro",
      stripeSubscription: {
        id: "sub_direct",
        status: "trialing",
      },
    });
  });

  test("replaces a customer id left behind by another Stripe account", async () => {
    listStripeSubscriptions.mockRejectedValue({ code: "resource_missing" });

    const result = await startFreeTrial({ plan: "pro" }, context);

    expect(result.success).toBe(true);
    expect(updateSet).toHaveBeenNthCalledWith(1, { stripeCustomerId: null });
    expect(createStripeCustomer).toHaveBeenCalledWith(
      {
        name: "Billing organization",
        email: "owner@orvo.test",
        metadata: {
          organizationId: "org_billing",
          customerType: "organization",
        },
      },
      { idempotencyKey: "orvo-customer-org_billing" },
    );
    expect(updateSet).toHaveBeenNthCalledWith(2, {
      stripeCustomerId: "cus_new",
    });
    expect(createStripeSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ customer: "cus_new" }),
      expect.anything(),
    );
  });

  test("does not grant another trial after cancellation", async () => {
    tx.query.subscription.findFirst.mockResolvedValue({
      status: "canceled",
      trialStart: new Date(0),
    });
    expect((await startFreeTrial({ plan: "pro" }, context)).success).toBe(
      false,
    );
    expect(createStripeSubscription).not.toHaveBeenCalled();
  });

  test("checks Stripe trial history even when the local trial is missing", async () => {
    listStripeSubscriptions.mockResolvedValue({
      data: [{ status: "canceled", trial_start: 1, trial_end: 2 }],
    });
    expect((await startFreeTrial({ plan: "pro" }, context)).success).toBe(
      false,
    );
    expect(createStripeSubscription).not.toHaveBeenCalled();
  });

  test.each(["active", "trialing", "incomplete", "past_due"])(
    "blocks direct provisioning when Stripe already has a %s subscription",
    async (status) => {
      listStripeSubscriptions.mockResolvedValue({ data: [{ status }] });

      const result = await startFreeTrial({ plan: "pro" }, context);

      expect(result).toEqual({
        success: false,
        error: "This organization already has a subscription.",
      });
      expect(createStripeSubscription).not.toHaveBeenCalled();
      expect(syncStripeSubscriptionState).not.toHaveBeenCalled();
    },
  );
});
