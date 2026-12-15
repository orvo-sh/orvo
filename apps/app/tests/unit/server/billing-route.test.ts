import { expect, test } from "vitest";
import { load } from "../../../src/routes/(dashboard)/a/[app_id]/settings/billing/+page.server";

test("billing opens when configured without an edition object", () => {
  const event = {
    locals: { container: { billingService: {} } },
  } as unknown as Parameters<typeof load>[0];

  expect(() => load(event)).not.toThrow();
});

test("billing returns 404 when not configured", () => {
  const event = {
    locals: { container: { billingService: null } },
  } as unknown as Parameters<typeof load>[0];

  expect(() => load(event)).toThrow(expect.objectContaining({ status: 404 }));
});
