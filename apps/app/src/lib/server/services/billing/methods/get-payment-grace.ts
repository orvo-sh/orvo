import type Stripe from "stripe";

const createGetPaymentGrace =
  ({ stripe }: { stripe: Stripe }) =>
  async (
    current: Stripe.Subscription,
    previous: {
      paymentGraceEnd: Date | null;
      paymentGraceInvoiceId: string | null;
    } | null,
  ) => {
    if (current.status !== "past_due") {
      // Retain the previous deadline so the notice worker can announce recovery.
      return {
        paymentGraceEnd: previous?.paymentGraceEnd ?? null,
        paymentGraceInvoiceId: previous?.paymentGraceInvoiceId ?? null,
      };
    }

    const open = await stripe.invoices.list({
      subscription: current.id,
      status: "open",
      limit: 100,
    });
    // Anchor to the oldest unpaid invoice. Later invoices and retries cannot
    // restart grace while an earlier debt remains outstanding.
    const invoice = open.data
      .filter((invoice) => invoice.amount_remaining > 0)
      .sort((a, b) => a.created - b.created)[0];
    if (!invoice) return { paymentGraceEnd: null, paymentGraceInvoiceId: null };
    if (previous?.paymentGraceInvoiceId === invoice.id) {
      return {
        paymentGraceEnd: previous.paymentGraceEnd,
        paymentGraceInvoiceId: invoice.id,
      };
    }

    let hasPaid = false;
    for await (const paid of stripe.invoices.list({
      subscription: current.id,
      status: "paid",
      limit: 100,
    })) {
      if (paid.amount_paid > 0 && paid.created < invoice.created) {
        hasPaid = true;
        break;
      }
    }
    return {
      paymentGraceEnd: hasPaid
        ? new Date(((invoice.due_date ?? invoice.created) + 7 * 86_400) * 1000)
        : null,
      paymentGraceInvoiceId: invoice.id,
    };
  };

export { createGetPaymentGrace };
