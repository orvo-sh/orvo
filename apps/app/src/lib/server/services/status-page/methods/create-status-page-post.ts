import { recordError } from "$lib/instrumentation";
import {
  statusPageComponent,
  statusPagePost,
  statusPagePostUpdate,
} from "@repo/db/schema";
import { err, genId, ok } from "@repo/utils";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { createStatusPagePostInputSchema } from "../schema";
import { bumpStatusPage, loadOwnedPage, newPublicKey } from "../shared";

import { type StatusPageDeps, closedStatuses } from "./shared";

const createCreateStatusPagePost =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof createStatusPagePostInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = createStatusPagePostInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Check the post.");
    const { pageId, body, componentIds, ...fields } = validated.data;
    try {
      const page = await loadOwnedPage(db, pageId, context.appId);
      if (!page) return err("Status page not found.");
      if (componentIds.length > 0) {
        const found = await db
          .select({ id: statusPageComponent.id })
          .from(statusPageComponent)
          .where(
            and(
              eq(statusPageComponent.pageId, pageId),
              inArray(statusPageComponent.id, componentIds),
            ),
          );
        if (found.length !== new Set(componentIds).size)
          return err("One of the components no longer exists.");
      }

      const id = genId("spp");
      const now = new Date();
      await db.transaction(async (tx) => {
        await tx.insert(statusPagePost).values({
          ...fields,
          id,
          pageId,
          publicKey: newPublicKey(),
          componentIds: [...new Set(componentIds)],
          startsAt: fields.startsAt ?? null,
          endsAt: fields.endsAt ?? null,
          resolvedAt: closedStatuses.has(fields.status) ? now : null,
          createdBy: context.userId,
        });
        await tx.insert(statusPagePostUpdate).values({
          id: genId("spu"),
          postId: id,
          status: fields.status,
          body,
          createdBy: context.userId,
        });
        await bumpStatusPage(tx, pageId, context.userId);
      });
      logger.info("createStatusPagePost: post created", {
        pageId,
        postId: id,
        kind: fields.kind,
      });
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error(
        "createStatusPagePost: failed to create status page post",
        error as Error,
      );
      return err("Failed to create the post.");
    }
  };

export { createCreateStatusPagePost };
