import { createHash } from "node:crypto";
import type { Email } from "$lib/server/email";
import type { DB } from "@repo/db";
import { organizationUsage } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { formatBytes } from "@repo/utils";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { sendUsageThresholdNoticeInputSchema } from "../schema";
import { escapeHtml, formatEmailDate, getBillingEmailAudience } from "./shared";

// Ingest queues one job when an organization first reaches each threshold in a period.
const createSendUsageThresholdNotice =
  ({
    db,
    email,
    logger,
    appBaseUrl,
  }: {
    db: DB;
    email: Email;
    logger: Logger;
    appBaseUrl: string;
  }) =>
  async (input: z.input<typeof sendUsageThresholdNoticeInputSchema>) => {
    const { organizationId, threshold } =
      sendUsageThresholdNoticeInputSchema.parse(input);
    const [usage, organization] = await Promise.all([
      db.query.organizationUsage.findFirst({
        where: eq(organizationUsage.organizationId, organizationId),
      }),
      db.query.organization.findFirst({
        where: (organization, { eq }) => eq(organization.id, organizationId),
      }),
    ]);
    // The marker clears when a new period starts, so a delayed job is out of date.
    const reachedAt = usage?.[`notified${threshold}At`];
    if (!usage || !organization || !reachedAt) return;

    const { owners, billingUrl } = await getBillingEmailAudience(
      { db, appBaseUrl },
      organizationId,
    );
    for (const owner of owners) {
      await email.sendEmail({
        to: owner.email,
        // A failed job is retried from the first owner.
        idempotencyKey: `usage-${createHash("sha256")
          .update(
            `${organizationId}:${usage.currentPeriodStart.toISOString()}:${threshold}:${owner.id}`,
          )
          .digest("hex")}`,
        subject:
          threshold === 100
            ? "You have used all of your included Orvo telemetry"
            : `You have used ${threshold}% of your included Orvo telemetry`,
        template: "billing-usage-threshold",
        props: {
          organizationName: escapeHtml(organization.name),
          threshold: String(threshold),
          used: formatBytes(
            usage.logsIngestedBytes +
              usage.tracesIngestedBytes +
              usage.metricsIngestedBytes,
            "GB",
          ),
          included: formatBytes(usage.ingestLimitBytes, "GB"),
          periodEnd: formatEmailDate(usage.currentPeriodEnd),
          consequence: usage.ingestOverageEnabled
            ? "Overage is enabled, so Orvo keeps accepting telemetry beyond the included amount and bills it as overage, up to any budget you set."
            : "Overage is off, so Orvo stops accepting new telemetry once the included amount is used, until the next billing period starts.",
          billingUrl: escapeHtml(billingUrl),
        },
      });
    }

    logger.info("sendUsageThresholdNotice: usage notice delivered", {
      organizationId,
      threshold,
      recipientCount: owners.length,
    });
  };

export { createSendUsageThresholdNotice };
