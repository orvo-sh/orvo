import { recordError } from "$lib/instrumentation";
import { statusPageDomain } from "@repo/db/schema";
import { err, ok } from "@repo/utils";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { statusPageIdSchema } from "../schema";

import { type StatusPageDeps, advanceDomain } from "./shared";

const createVerifyStatusPageDomain =
  (deps: StatusPageDeps) =>
  async (
    input: z.input<typeof statusPageIdSchema>,
    context: { appId: string },
  ) => {
    const id = statusPageIdSchema.safeParse(input);
    if (!id.success) return err(id.error.message);
    try {
      const domain = await deps.db.query.statusPageDomain.findFirst({
        where: eq(statusPageDomain.id, id.data),
        with: { page: { columns: { appId: true } } },
      });
      if (!domain || domain.page.appId !== context.appId)
        return err("Domain not found.");
      if (domain.status === "expired" || domain.status === "failed") {
        return err(
          "This claim has expired. Remove it and add the domain again.",
        );
      }
      const status = await advanceDomain(deps, domain, new Date());
      return ok({ status });
    } catch (error) {
      recordError(error);
      deps.logger.error(
        "verifyStatusPageDomain: failed to verify status page domain",
        error as Error,
      );
      return err("Couldn't check the domain right now. Try again in a minute.");
    }
  };

export { createVerifyStatusPageDomain };
