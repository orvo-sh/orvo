import { recordError } from "$lib/instrumentation";
import { statusPageDomain } from "@repo/db/schema";
import { statusKeys } from "@repo/uptime-core";
import { err, ok } from "@repo/utils";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { statusPageIdSchema } from "../schema";
import { bumpStatusPage } from "../shared";

import { type StatusPageDeps } from "./shared";

const createRemoveStatusPageDomain =
  (deps: StatusPageDeps) =>
  async (
    input: z.input<typeof statusPageIdSchema>,
    context: { appId: string; userId: string },
  ) => {
    const id = statusPageIdSchema.safeParse(input);
    if (!id.success) return err(id.error.message);
    const { db, storage, cloudflare, logger } = deps;
    try {
      const domain = await db.query.statusPageDomain.findFirst({
        where: eq(statusPageDomain.id, id.data),
        with: { page: { columns: { appId: true } } },
      });
      if (!domain || domain.page.appId !== context.appId)
        return err("Domain not found.");
      if (storage) {
        await storage.putJson(statusKeys.host(domain.hostname), {
          state: "removed",
          at: new Date().toISOString(),
        });
      }
      if (cloudflare && domain.cloudflareHostnameId)
        await cloudflare.remove(domain.cloudflareHostnameId);
      await db
        .delete(statusPageDomain)
        .where(eq(statusPageDomain.id, domain.id));
      await bumpStatusPage(db, domain.pageId, context.userId);
      logger.info("removeStatusPageDomain: domain removed", {
        pageId: domain.pageId,
        domainId: domain.id,
      });
      return ok({ id: domain.id });
    } catch (error) {
      recordError(error);
      logger.error(
        "removeStatusPageDomain: failed to remove status page domain",
        error as Error,
      );
      return err("Failed to remove the domain. Try again.");
    }
  };

export { createRemoveStatusPageDomain };
