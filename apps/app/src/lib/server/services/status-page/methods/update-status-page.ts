import { recordError } from "$lib/instrumentation";
import { statusPage } from "@repo/db/schema";
import { err, ok } from "@repo/utils";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { updateStatusPageInputSchema } from "../schema";
import { isSlugTaken, loadOwnedPage } from "../shared";
import { type StatusPageDeps } from "./shared";

const createUpdateStatusPage =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof updateStatusPageInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = updateStatusPageInputSchema.safeParse(input);
    if (!validated.success)
      return err(
        validated.error.issues[0]?.message ?? "Check the page details.",
      );
    const { id, ...fields } = validated.data;
    try {
      const page = await loadOwnedPage(db, id, context.appId);
      if (!page) return err("Status page not found.");
      if (
        fields.slug !== page.slug &&
        (await isSlugTaken(db, fields.slug, id))
      ) {
        return err("That address is taken. Choose another.");
      }
      await db
        .update(statusPage)
        .set({
          ...fields,
          revision: sql`${statusPage.revision} + 1`,
          updatedBy: context.userId,
        })
        .where(eq(statusPage.id, id));
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error(
        "updateStatusPage: failed to update status page",
        error as Error,
      );
      return err("Failed to update status page.");
    }
  };

export { createUpdateStatusPage };
