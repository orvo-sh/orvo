import { createSendToDestination } from "$lib/server/services/notification-delivery/shared";
import { expect, test, vi } from "vitest";

test("a rejected recipient does not block the others, and retries reuse each recipient's key", async () => {
  const sendEmail = vi.fn(async (input: { to: string }) => {
    if (input.to === "bad@example.com") throw new Error("Rejected.");
    return "email";
  });
  const send = createSendToDestination({
    encryption: {} as never,
    email: { sendEmail } as never,
  });
  const deliver = (deliveryId: string) =>
    send(
      {
        kind: "email",
        emailRecipients: ["a@example.com", "bad@example.com", "c@example.com"],
      } as never,
      { app: { name: "Shop" }, destination: { name: "On-call" } },
      "destination.test",
      deliveryId,
    );

  expect(await deliver("ntdl_1")).toMatchObject({
    success: false,
    errorMessage: "Rejected.",
  });
  await deliver("ntdl_1");
  await deliver("ntdl_2");

  const calls = sendEmail.mock.calls.map(
    ([input]) => input as { to: string; idempotencyKey?: string },
  );
  expect(calls.slice(0, 3).map((call) => call.to)).toEqual([
    "a@example.com",
    "bad@example.com",
    "c@example.com",
  ]);
  const keys = calls.map((call) => call.idempotencyKey);
  expect(new Set(keys.slice(0, 3)).size).toBe(3);
  expect(keys.slice(3, 6)).toEqual(keys.slice(0, 3));
  expect(keys.slice(6)).not.toEqual(keys.slice(0, 3));
});
