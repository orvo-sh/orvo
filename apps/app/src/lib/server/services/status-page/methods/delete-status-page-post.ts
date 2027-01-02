import { recordError } from "$lib/instrumentation";
import { statusPagePost } from "@repo/db/schema";
import { err, ok } from "@repo/utils";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { statusPageIdSchema } from "../schema";
import { bumpStatusPage } from "../shared";

import { type StatusPageDeps, loadOwnedPost } from "./shared";

const createDeleteStatusPagePost =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof statusPageIdSchema>,
    context: { appId: string; userId: string },
  ) => {
    const id = statusPageIdSchema.safeParse(input);
    if (!id.success) return err(id.error.message);
    try {
      const post = await loadOwnedPost(db, id.data, context.appId);
      if (!post) return err("Post not found.");
      await db.transaction(async (tx) => {
        await tx.delete(statusPagePost).where(eq(statusPagePost.id, post.id));
        await bumpStatusPage(tx, post.pageId, context.userId);
      });
      return ok({ id: post.id });
    } catch (error) {
      recordError(error);
      logger.error(
        "deleteStatusPagePost: failed to delete status page post",
        error as Error,
      );
      return err("Failed to delete the post.");
    }
  };

export { createDeleteStatusPagePost };
