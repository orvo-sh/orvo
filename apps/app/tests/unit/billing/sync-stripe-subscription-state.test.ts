import { createTestLogger } from "../../helpers/logger";
import { createSyncStripeSubscriptionState } from "$lib/server/services/billing/shared";
import { describe, expect, test, vi } from "vitest";

describe("createSyncStripeSubscriptionState", () => {
  test("upserts the Stripe subscription and aligns organization billing state", async () => {
    const subscriptionValues = vi.fn();
    const subscriptionUpsert = vi.fn();
    const organizationUpdates: Record<string, unknown>[] = [];
    const usageUpdates: Record<string, unknown>[] = [];
    const tx = {
      execute: vi.fn(),
      insert: vi.fn(() => ({
        values: vi.fn((values) => {
          subscriptionValues(values);
          return { onConflictDoUpdate: subscriptionUpsert };
        }),
      })),
      update: vi.fn(() => ({
        set: vi.fn((values) => {
          const updates = values.currentPeriodStart
            ? usageUpdates
            : organizationUpdates;
          updates.push(values);
          return { where: vi.fn().mockResolvedValue(undefined) };
        }),
      })),
      query: {
        organization: {
          findFirst: vi.fn().mockResolvedValue({ id: "org_cartlane" }),
        },
        subscription: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        organizationUsage: {
          findFirst: vi.fn().mockResolvedValue({
            currentPeriodStart: new Date("2026-06-06T07:44:55.000Z"),
          }),
        },
      },
    };
    const sync = createSyncStripeSubscriptionState({
      stripe: {} as never,
      logger: createTestLogger(),
      db: {
        transaction: vi.fn((operation) => operation(tx)),
      } as never,
      config: { trialDays: 14 },
    });

    await sync({
      organizationId: "org_cartlane",
      plan: "pro",
      stripeSubscription: {
        id: "sub_cartlane",
        customer: "cus_cartlane",
        status: "trialing",
        trial_start: 1_788_767_095,
        trial_end: 1_789_976_695,
        cancel_at_period_end: false,
        cancel_at: null,
        canceled_at: null,
        ended_at: null,
        schedule: null,
        items: {
          data: [
            {
              current_period_start: 1_788_767_095,
              current_period_end: 1_789_976_695,
              quantity: 1,
              price: { recurring: { interval: "month" } },
            },
          ],
        },
      } as never,
    });

    expect(subscriptionValues).toHaveBeenCalledWith(
      expect.objectContaining({
        referenceId: "org_cartlane",
        stripeCustomerId: "cus_cartlane",
        stripeSubscriptionId: "sub_cartlane",
        status: "trialing",
        periodEnd: new Date(1_789_976_695 * 1_000),
        trialEnd: new Date(1_789_976_695 * 1_000),
      }),
    );
    expect(subscriptionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        target: expect.anything(),
        set: expect.objectContaining({ status: "trialing" }),
      }),
    );
    expect(organizationUpdates).toEqual([
      {
        billingPlan: "pro",
        billingStatus: "trialing",
        stripeCustomerId: "cus_cartlane",
      },
    ]);
    expect(usageUpdates[0]).toMatchObject({
      currentPeriodStart: new Date(1_788_767_095 * 1_000),
      currentPeriodEnd: new Date(1_789_976_695 * 1_000),
      logsIngestedBytes: 0,
      stripeIngestBytesReported: 0,
    });
  });

  test("refreshes the existing live row when Stripe rotates the subscription", async () => {
    const setSubscription = vi.fn();
    const whereSubscription = vi.fn().mockResolvedValue(undefined);
    const tx = {
      execute: vi.fn(),
      insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue(undefined) })),
      update: vi.fn((table) => {
        if (table === undefined) return { set: vi.fn() };
        return {
          set: vi.fn((values) => {
            if (values.stripeSubscriptionId) {
              setSubscription(values);
              return { where: whereSubscription };
            }
            return { where: vi.fn().mockResolvedValue(undefined) };
          }),
        };
      }),
      query: {
        organization: {
          findFirst: vi.fn().mockResolvedValue({ id: "org_cartlane" }),
        },
        subscription: {
          findFirst: vi.fn().mockResolvedValue({ id: "sub_old" }),
        },
        organizationUsage: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      },
    };
    const sync = createSyncStripeSubscriptionState({
      stripe: {} as never,
      logger: createTestLogger(),
      db: {
        transaction: vi.fn((operation) => operation(tx)),
      } as never,
      config: { trialDays: 14 },
    });

    await sync({
      organizationId: "org_cartlane",
      plan: "pro",
      stripeSubscription: {
        id: "sub_new",
        customer: "cus_cartlane",
        status: "active",
        trial_start: null,
        trial_end: null,
        cancel_at_period_end: false,
        cancel_at: null,
        canceled_at: null,
        ended_at: null,
        schedule: null,
        items: {
          data: [
            {
              current_period_start: 1_788_767_095,
              current_period_end: 1_789_976_695,
              quantity: 1,
              price: { recurring: { interval: "month" } },
            },
          ],
        },
      } as never,
    });

    expect(setSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        stripeSubscriptionId: "sub_new",
        stripeCustomerId: "cus_cartlane",
        status: "active",
      }),
    );
    expect(whereSubscription).toHaveBeenCalled();
  });
});

describe("billing transition logging", () => {
  test.each(["changed", "unchanged", "rollback"] as const)(
    "logs only committed transitions: %s",
    async (mode) => {
      const info = vi.fn();
      const currentPeriodStart = new Date(1_788_767_095 * 1000);
      const tx = {
        execute: vi.fn(),
        query: {
          organization: { findFirst: async () => ({ id: "org_cartlane" }) },
          subscription: {
            findFirst: async () => ({
              id: "sub_local",
              stripeSubscriptionId: "sub_stripe",
              plan: "pro",
              status: mode === "changed" ? "trialing" : "active",
              cancelAtPeriodEnd: false,
            }),
          },
          organizationUsage: {
            findFirst: async () => ({ currentPeriodStart }),
          },
        },
        update: () => ({ set: () => ({ where: async () => undefined }) }),
      };
      const sync = createSyncStripeSubscriptionState({
        stripe: {} as never,
        logger: { info },
        config: { trialDays: 14 },
        db: {
          transaction: async (
            operation: (database: typeof tx) => Promise<unknown>,
          ) => {
            const result = await operation(tx);
            expect(info).not.toHaveBeenCalled();
            if (mode === "rollback") throw new Error("Commit failed");
            return result;
          },
        } as never,
      });
      const operation = sync({
        organizationId: "org_test",
        plan: "pro",
        stripeSubscription: {
          id: "sub_stripe",
          customer: "cus_test",
          status: "active",
          trial_start: null,
          trial_end: null,
          cancel_at_period_end: false,
          cancel_at: null,
          canceled_at: null,
          ended_at: null,
          schedule: null,
          items: {
            data: [
              {
                current_period_start: 1_788_767_095,
                current_period_end: 1_789_976_695,
                price: { recurring: { interval: "month" } },
              },
            ],
          },
        } as never,
      });
      if (mode === "rollback")
        await expect(operation).rejects.toThrow("Commit failed");
      else await operation;
      if (mode === "changed") {
        expect(info).toHaveBeenCalledExactlyOnceWith(
          "syncStripeSubscriptionState: subscription state changed",
          expect.objectContaining({
            organizationId: "org_test",
            previousStatus: "trialing",
            status: "active",
          }),
        );
      } else expect(info).not.toHaveBeenCalled();
    },
  );
});
