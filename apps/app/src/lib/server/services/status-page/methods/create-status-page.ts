import { recordError } from "$lib/instrumentation";
import { statusPage } from "@repo/db/schema";
import { err, genId, ok } from "@repo/utils";
import { z } from "zod";
import { createStatusPageInputSchema } from "../schema";
import { isSlugTaken } from "../shared";
import { type StatusPageDeps } from "./shared";

const createCreateStatusPage =
  ({ db, logger }: StatusPageDeps) =>
  async (
    input: z.input<typeof createStatusPageInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = createStatusPageInputSchema.safeParse(input);
    if (!validated.success)
      return err(
        validated.error.issues[0]?.message ?? "Check the page details.",
      );
    try {
      if (await isSlugTaken(db, validated.data.slug))
        return err("That address is taken. Choose another.");
      const id = genId("stp");
      await db.insert(statusPage).values({
        id,
        appId: context.appId,
        title: validated.data.title,
        slug: validated.data.slug,
        createdBy: context.userId,
        updatedBy: context.userId,
      });
      logger.info("createStatusPage: status page created", {
        appId: context.appId,
        pageId: id,
      });
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error(
        "createStatusPage: failed to create status page",
        error as Error,
      );
      return err("Failed to create status page.");
    }
  };

export { createCreateStatusPage };
