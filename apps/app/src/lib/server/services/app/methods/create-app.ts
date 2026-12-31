import { recordError } from "$lib/instrumentation";
import type { AlertRuleService } from "$lib/server/services/alert-rule";
import type { IngestionKeyService } from "$lib/server/services/ingestion-key";
import { and, eq, isNull, type DB } from "@repo/db";
import { app, organization, member } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, genId, ok } from "@repo/utils";
import { z } from "zod";

import { createAppInputSchema } from "../schema";
import { isAppNameConflict } from "./shared";

const createCreateApp =
  ({
    db,
    logger,
    ingestionKeyService,
    alertRuleService,
  }: {
    db: DB;
    logger: Logger;
    ingestionKeyService: IngestionKeyService;
    alertRuleService: AlertRuleService;
  }) =>
  async (
    input: z.input<typeof createAppInputSchema>,
    context: { organizationId: string; userId: string },
  ) => {
    const validated = createAppInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const id = genId("app");

      const created = await db.transaction(async (tx) => {
        const [parent] = await tx
          .select({ id: organization.id })
          .from(organization)
          .where(
            and(
              eq(organization.id, context.organizationId),
              isNull(organization.deletionRequestedAt),
            ),
          )
          .for("share");
        const [membership] = await tx
          .select({ id: member.id })
          .from(member)
          .where(
            and(
              eq(member.organizationId, context.organizationId),
              eq(member.userId, context.userId),
            ),
          )
          .for("share");
        if (!parent || !membership) return err("Organization not found.");
        const [createdApp] = await tx
          .insert(app)
          .values({
            id,
            organizationId: context.organizationId,
            name: validated.data.name,
            logo: validated.data.logo,
            createdBy: context.userId,
            updatedBy: context.userId,
          })
          .onConflictDoNothing({ target: [app.organizationId, app.name] })
          .returning({ id: app.id });

        if (!createdApp) {
          return err("An app with this name already exists.");
        }

        const results = await Promise.all([
          ingestionKeyService.createIngestionKey(
            { name: "Default key" },
            { appId: id, userId: context.userId },
            tx,
          ),
          alertRuleService.seedDefaultAlertRules(
            { appId: id, userId: context.userId },
            tx,
          ),
        ]);

        for (const result of results) {
          if (!result.success) {
            throw new Error(result.error);
          }
        }

        return ok({ id });
      });

      if (!created.success) return created;

      logger.info("createApp: app created", {
        organizationId: context.organizationId,
        userId: context.userId,
        appId: id,
      });
      return ok({ id });
    } catch (error) {
      if (isAppNameConflict(error)) {
        return err("An app with this name already exists.");
      }

      recordError(error);
      logger.error("createApp: failed to create app", error as Error);
      return err("Failed to create app.");
    }
  };

export { createCreateApp };
