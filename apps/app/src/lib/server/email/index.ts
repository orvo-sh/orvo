import { createTransport, type Transporter } from "nodemailer";
import { Resend } from "resend";
import { createHash } from "node:crypto";
import { renderTemplate, type Template } from "./email.generated";

type EmailTransport = "console" | "resend" | "smtp";

type EmailInput = {
  to: string;
  subject: string;
  from?: string;
  idempotencyKey?: string;
} & Template;

class Email {
  private resend?: Resend;
  private smtp?: Transporter;
  private transport: EmailTransport;
  private from: string;
  constructor(config: {
    transport: EmailTransport;
    resendApiKey?: string;
    smtpUrl?: string;
    from?: string;
  }) {
    this.from = config.from || "Orvo <no-reply@mail.orvo.sh>";
    if (config.transport === "resend" && !config.resendApiKey)
      throw new Error(
        "Resend API key is required when transport is set to 'resend'.",
      );
    if (config.resendApiKey) {
      this.resend = new Resend(config.resendApiKey);
    }
    if (config.transport === "smtp") {
      if (!config.smtpUrl)
        throw new Error("An SMTP URL is required when transport is 'smtp'.");
      this.smtp = createTransport(config.smtpUrl, { from: this.from });
    }
    this.transport = config.transport;
  }

  async sendEmail(input: EmailInput) {
    const html = renderTemplate(input);

    switch (this.transport) {
      case "resend": {
        const send = () =>
          this.resend?.emails.send(
            {
              from: this.from,
              to: [input.to],
              subject: input.subject,
              html,
            },
            input.idempotencyKey
              ? { idempotencyKey: input.idempotencyKey }
              : undefined,
          );
        let response = await send();
        // Bursts of notifications can exceed the provider's per-second limit.
        for (
          let attempt = 1;
          attempt <= 4 && response?.error?.name === "rate_limit_exceeded";
          attempt++
        ) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 1_000));
          response = await send();
        }

        if (!response) throw new Error("Failed to get response from resend.");
        if (response?.error) throw new Error(response.error.message);
        return response.data.id;
      }

      case "smtp": {
        const sent = await this.smtp?.sendMail({
          to: input.to,
          subject: input.subject,
          html,
          // SMTP has no idempotency; a stable ID lets mailboxes drop a retried copy.
          messageId: input.idempotencyKey
            ? `<${createHash("sha256").update(input.idempotencyKey).digest("hex")}@orvo>`
            : undefined,
        });
        if (!sent) throw new Error("Failed to get a response from SMTP.");
        return sent.messageId;
      }

      case "console":
        console.log(`
========================================
TO: ${input.to}
SUBJECT: ${input.subject}
========================================
${html}
========================================
`);

        return "console";
    }
  }
}

export { Email, type EmailInput };
