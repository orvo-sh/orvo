import { recordError } from "$lib/instrumentation";
import { and, eq, sql, type DB } from "@repo/db";
import {
  app,
  member,
  organization,
  session,
  subscription,
} from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import type Stripe from "stripe";
import type { z } from "zod";
import type { AppService } from "../../app";
import { deleteOrganizationInputSchema } from "../schema";

const createDeleteOrganization =
  ({
    db,
    logger,
    appService,
    stripe,
  }: {
    db: DB;
    logger: Logger;
    appService: Pick<AppService, "deleteApp">;
    stripe: Stripe | null;
  }) =>
  async (
    input: z.input<typeof deleteOrganizationInputSchema>,
    context: { organizationId: string; userId: string; soleMemberOnly?: true },
  ) => {
    const validated = deleteOrganizationInputSchema.safeParse(input);
    if (!validated.success)
      return err("Enter the organization name to confirm deletion.");
    const startedAt = Date.now();
    try {
      const result = await db.transaction(async (tx) => {
        // Serialize with trial creation, Checkout, and Stripe reconciliation.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${context.organizationId}))`,
        );
        // Lock the parent before capturing apps so new app creation cannot race.
        const [owned] = await tx
          .select({
            id: organization.id,
            name: organization.name,
            stripeCustomerId: organization.stripeCustomerId,
          })
          .from(organization)
          .innerJoin(member, eq(member.organizationId, organization.id))
          .where(
            and(
              eq(organization.id, context.organizationId),
              eq(member.userId, context.userId),
              eq(member.role, "owner"),
            ),
          )
          .for("update", { of: [organization, member] });
        if (!owned)
          return err(
            "Only an organization owner can delete this organization.",
          );
        if (validated.data.name !== owned.name)
          return err("The organization name does not match.");
        if (context.soleMemberOnly) {
          const members = await tx
            .select({ id: member.id })
            .from(member)
            .where(eq(member.organizationId, owned.id))
            .limit(2);
          if (members.length !== 1)
            return err("Organization membership changed. Please try again.");
        }
        const apps = await tx
          .select({ id: app.id, name: app.name })
          .from(app)
          .where(eq(app.organizationId, owned.id))
          .orderBy(app.id)
          .for("update");
        for (const currentApp of apps) {
          const deleted = await appService.deleteApp(currentApp, context, tx);
          if (!deleted.success) throw new Error(deleted.error);
        }

        const subscriptions = await tx
          .select({
            customerId: subscription.stripeCustomerId,
            subscriptionId: subscription.stripeSubscriptionId,
          })
          .from(subscription)
          .where(eq(subscription.referenceId, owned.id))
          .for("update");
        const customerIds = [
          ...new Set(
            [
              owned.stripeCustomerId,
              ...subscriptions.map(({ customerId }) => customerId),
            ].filter((id): id is string => Boolean(id)),
          ),
        ];
        const subscriptionIds = [
          ...new Set(
            subscriptions
              .map(({ subscriptionId }) => subscriptionId)
              .filter((id): id is string => Boolean(id)),
          ),
        ];
        if ((customerIds.length || subscriptionIds.length) && !stripe)
          throw new Error("Stripe is unavailable for organization deletion.");
        for (const id of subscriptionIds) {
          try {
            const current = await stripe!.subscriptions.retrieve(id);
            if (current.status !== "canceled")
              await stripe!.subscriptions.cancel(id);
          } catch (error) {
            if ((error as { code?: string }).code !== "resource_missing")
              throw error;
          }
        }
        for (const id of customerIds) {
          try {
            await stripe!.customers.del(id);
          } catch (error) {
            if ((error as { code?: string }).code !== "resource_missing")
              throw error;
          }
        }
        await tx
          .update(session)
          .set({ activeOrganizationId: null })
          .where(eq(session.activeOrganizationId, owned.id));
        await tx
          .delete(subscription)
          .where(eq(subscription.referenceId, owned.id));
        await tx.delete(organization).where(eq(organization.id, owned.id));
        return ok({ id: owned.id, appCount: apps.length });
      });
      if (result.success)
        logger.info("deleteOrganization: organization deleted", {
          organizationId: result.data.id,
          userId: context.userId,
          appCount: result.data.appCount,
          durationMs: Date.now() - startedAt,
        });
      return result.success ? ok({ id: result.data.id }) : result;
    } catch (error) {
      recordError(error);
      logger.error(
        "deleteOrganization: failed to delete organization",
        error as Error,
      );
      return err("Failed to delete organization. Please try again.");
    }
  };

export { createDeleteOrganization };
