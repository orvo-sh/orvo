import { describe, expect, test, vi } from "vitest";
import { createGetPaymentGrace } from "$lib/server/services/billing/methods/get-payment-grace";
import { getBillingNotice } from "$lib/server/services/billing/methods/send-billing-notices";

const epoch = 1_800_000_000;
const invoice = { id: "in_first", created: epoch, amount_remaining: 4900 };
const list = (paid = true) =>
  vi.fn((input) =>
    input.status === "open"
      ? Promise.resolve({ data: [invoice] })
      : {
          async *[Symbol.asyncIterator]() {
            if (paid) yield { amount_paid: 4900, created: epoch - 30 * 86400 };
          },
        },
  );

describe("payment grace policy", () => {
  test("does not extend the deadline when a renewal is retried", async () => {
    const invoices = list();
    const deadline = new Date((epoch + 7 * 86400) * 1000);
    const grace = createGetPaymentGrace({
      stripe: { invoices: { list: invoices } } as never,
    });
    expect(
      await grace({ id: "sub_test", status: "past_due" } as never, {
        paymentGraceEnd: deadline,
        paymentGraceInvoiceId: invoice.id,
      }),
    ).toEqual({ paymentGraceEnd: deadline, paymentGraceInvoiceId: invoice.id });
    expect(invoices).toHaveBeenCalledTimes(1);
  });

  test("a first failed payment never receives grace", async () => {
    const grace = createGetPaymentGrace({
      stripe: { invoices: { list: list(false) } } as never,
    });
    expect(
      (await grace({ id: "sub_test", status: "past_due" } as never, null))
        .paymentGraceEnd,
    ).toBeNull();
  });

  test("zero-value trial invoices do not establish paid history", async () => {
    const invoices = vi.fn((input) =>
      input.status === "open"
        ? Promise.resolve({ data: [invoice] })
        : {
            async *[Symbol.asyncIterator]() {
              yield { amount_paid: 0, created: epoch - 86400 };
            },
          },
    );
    const grace = createGetPaymentGrace({
      stripe: { invoices: { list: invoices } } as never,
    });
    expect(
      (await grace({ id: "sub_test", status: "past_due" } as never, null))
        .paymentGraceEnd,
    ).toBeNull();
  });

  test("uses the oldest outstanding invoice even if newer invoices exist", async () => {
    const invoices = list();
    invoices.mockImplementationOnce(() =>
      Promise.resolve({
        data: [{ ...invoice, id: "in_new", created: epoch + 86400 }, invoice],
      }),
    );
    const grace = createGetPaymentGrace({
      stripe: { invoices: { list: invoices } } as never,
    });
    expect(
      await grace({ id: "sub_test", status: "past_due" } as never, null),
    ).toEqual({
      paymentGraceEnd: new Date((epoch + 7 * 86400) * 1000),
      paymentGraceInvoiceId: invoice.id,
    });
  });

  test("an invoice lookup failure cannot grant a new grace period", async () => {
    const grace = createGetPaymentGrace({
      stripe: {
        invoices: { list: vi.fn().mockRejectedValue(new Error("Unavailable")) },
      } as never,
    });
    await expect(
      grace({ id: "sub_test", status: "past_due" } as never, null),
    ).rejects.toThrow("Unavailable");
  });
});

describe("time-based billing notices", () => {
  const current = {
    status: "past_due",
    trialStart: null,
    trialEnd: null,
    endedAt: null,
    periodStart: null,
    paymentGraceEnd: new Date(epoch * 1000),
    paymentGraceInvoiceId: "in_first",
  };
  test("suspends exactly at the deadline", () => {
    expect(getBillingNotice(current, epoch * 1000)?.kind).toBe(
      "billing-service-suspended",
    );
    expect(getBillingNotice(current, epoch * 1000 - 1)?.kind).toBe(
      "billing-grace-ending",
    );
  });
  test("only active subscriptions receive recovery notices", () => {
    expect(
      getBillingNotice({ ...current, status: "active" }, epoch * 1000)?.kind,
    ).toBe("billing-service-restored");
    expect(
      getBillingNotice({ ...current, status: "unpaid" }, epoch * 1000 - 1)
        ?.kind,
    ).toBe("billing-service-suspended");
  });
  test("early trial cancellation sends trial-ended copy", () => {
    expect(
      getBillingNotice(
        {
          ...current,
          paymentGraceEnd: null,
          status: "canceled",
          trialStart: new Date((epoch - 86400) * 1000),
          trialEnd: new Date((epoch + 86400) * 1000),
          endedAt: new Date(epoch * 1000),
        },
        epoch * 1000,
      )?.kind,
    ).toBe("billing-trial-expired");
  });
});
