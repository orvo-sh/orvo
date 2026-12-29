import { beforeEach, expect, test, vi } from "vitest";
import { Email } from "$lib/server/email";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send };
  },
}));
beforeEach(() => send.mockReset());

test("production email uses the operator's sender and preserves provider idempotency", async () => {
  send.mockResolvedValue({ data: { id: "mail-test" } });
  const email = new Email({
    transport: "resend",
    resendApiKey: "test",
    from: "Orvo <alerts@example.com>",
  });
  await expect(
    email.sendEmail({
      to: "owner@example.com",
      subject: "Verify",
      template: "otp",
      props: { code: "123456", purpose: "sign-up" },
      idempotencyKey: "delivery-test",
    }),
  ).resolves.toBe("mail-test");
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({
      from: "Orvo <alerts@example.com>",
      to: ["owner@example.com"],
    }),
    { idempotencyKey: "delivery-test" },
  );
});

test("production email propagates provider rejection", async () => {
  send.mockResolvedValue({ error: { message: "Sender is not verified" } });
  const email = new Email({
    transport: "resend",
    resendApiKey: "test",
    from: "alerts@example.com",
  });
  await expect(
    email.sendEmail({
      to: "owner@example.com",
      subject: "Verify",
      template: "otp",
      props: { code: "123456", purpose: "sign-up" },
    }),
  ).rejects.toThrow("Sender is not verified");
});
