import { recordError } from "$lib/instrumentation";
import { statusPagePost, statusPagePostUpdate } from "@repo/db/schema";
import { err, genId, ok } from "@repo/utils";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { addStatusPagePostUpdateInputSchema } from "../schema";
import { bumpStatusPage } from "../shared";

import { type StatusPageDeps, closedStatuses, loadOwnedPost } from "./shared";

const createAddStatusPagePostUpdate =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof addStatusPagePostUpdateInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = addStatusPagePostUpdateInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Check the update.");
    try {
      const post = await loadOwnedPost(
        db,
        validated.data.postId,
        context.appId,
      );
      if (!post) return err("Post not found.");
      const incident = [
        "investigating",
        "identified",
        "monitoring",
        "resolved",
      ].includes(validated.data.status);
      if (incident !== (post.kind === "incident"))
        return err("That status doesn't fit this kind of post.");

      const now = new Date();
      await db.transaction(async (tx) => {
        await tx.insert(statusPagePostUpdate).values({
          id: genId("spu"),
          postId: post.id,
          status: validated.data.status,
          body: validated.data.body,
          createdBy: context.userId,
        });
        await tx
          .update(statusPagePost)
          .set({
            status: validated.data.status,
            resolvedAt: closedStatuses.has(validated.data.status)
              ? (post.resolvedAt ?? now)
              : null,
          })
          .where(eq(statusPagePost.id, post.id));
        await bumpStatusPage(tx, post.pageId, context.userId);
      });
      return ok({ id: post.id });
    } catch (error) {
      recordError(error);
      logger.error(
        "addStatusPagePostUpdate: failed to add status page post update",
        error as Error,
      );
      return err("Failed to add the update.");
    }
  };

export { createAddStatusPagePostUpdate };
