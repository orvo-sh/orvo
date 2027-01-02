import { recordError } from "$lib/instrumentation";
import { statusPage } from "@repo/db/schema";
import { err, ok } from "@repo/utils";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { createPublishStatusPages } from "./publish";
import { setStatusPageVisibilityInputSchema } from "../schema";
import { bumpStatusPage, loadOwnedPage } from "../shared";
import { type StatusPageDeps } from "./shared";

const createSetStatusPageVisibility =
  ({
    db,
    logger,
    storage,
    publish,
  }: StatusPageDeps & {
    publish: ReturnType<typeof createPublishStatusPages>;
  }) =>
  async (
    input: z.input<typeof setStatusPageVisibilityInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = setStatusPageVisibilityInputSchema.safeParse(input);
    if (!validated.success) return err(validated.error.message);
    try {
      const page = await loadOwnedPage(db, validated.data.id, context.appId);
      if (!page) return err("Status page not found.");
      await db
        .update(statusPage)
        .set({
          visibility: validated.data.visibility,
          updatedBy: context.userId,
        })
        .where(eq(statusPage.id, page.id));
      await bumpStatusPage(db, page.id);
      logger.info("setStatusPageVisibility: visibility changed", {
        pageId: page.id,
        visibility: validated.data.visibility,
      });
      const publication = storage
        ? await publish({ pageId: page.id, appId: context.appId })
        : null;
      return ok({
        visibility: validated.data.visibility,
        synced:
          publication?.success === true &&
          (validated.data.visibility === "public"
            ? publication.data.published > 0
            : publication.data.unpublished > 0),
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "setStatusPageVisibility: failed to change status page visibility",
        error as Error,
      );
      return err("Failed to change status page visibility.");
    }
  };

export { createSetStatusPageVisibility };
