import type { DB } from "@repo/db";
import { notificationDestination } from "@repo/db/schema";
import { and, eq } from "drizzle-orm";
import { err, ok } from "@repo/utils";
import type { NotificationDeliveryService } from "../../notification-delivery";

const createTestIntegration =
  ({
    db,
    notificationDeliveryService,
  }: {
    db: DB;
    notificationDeliveryService: Pick<
      NotificationDeliveryService,
      "createTestDelivery"
    >;
  }) =>
  async (context: { appId: string }) => {
    const destination = await db.query.notificationDestination.findFirst({
      where: and(
        eq(notificationDestination.appId, context.appId),
        eq(notificationDestination.kind, "slack"),
      ),
    });
    if (!destination) return err("Slack is not connected.");
    const attempt = await notificationDeliveryService.createTestDelivery(
      destination,
      context,
    );
    return attempt.success
      ? ok(undefined)
      : err(attempt.errorMessage ?? "Slack test notification failed.");
  };

export { createTestIntegration };
