import { Resend } from "resend";
import { renderTemplate, type Template } from "./email.generated";

type EmailTransport = "console" | "resend";

type EmailInput = {
  to: string;
  subject: string;
  from?: string;
  idempotencyKey?: string;
} & Template;

class Email {
  private resend?: Resend;
  private transport: EmailTransport;
  private from: string;
  constructor(config: {
    transport: EmailTransport;
    resendApiKey?: string;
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
