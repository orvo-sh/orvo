import { recordError } from "$lib/instrumentation";
import { statusPageDomain } from "@repo/db/schema";
import { err, generateRandomString, genId, ok } from "@repo/utils";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { addStatusPageDomainInputSchema } from "../schema";
import { loadOwnedPage } from "../shared";

import { type StatusPageDeps } from "./shared";

const blockedSuffixes = (deps: StatusPageDeps) =>
  ["orvo.sh", deps.config.domain].filter((value): value is string =>
    Boolean(value),
  );

const createAddStatusPageDomain =
  (deps: StatusPageDeps) =>
  async (
    input: z.input<typeof addStatusPageDomainInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const { db, logger, config } = deps;
    const validated = addStatusPageDomainInputSchema.safeParse(input);
    if (!validated.success)
      return err(validated.error.issues[0]?.message ?? "Enter a valid domain.");
    if (!config.cnameTarget)
      return err("Custom domains aren't set up on this Orvo deployment.");
    const { pageId, hostname } = validated.data;
    if (
      blockedSuffixes(deps).some(
        (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
      )
    ) {
      return err("Use a domain you own.");
    }
    try {
      const page = await loadOwnedPage(db, pageId, context.appId);
      if (!page) return err("Status page not found.");
      const taken = await db.query.statusPageDomain.findFirst({
        columns: { id: true },
        where: eq(statusPageDomain.hostname, hostname),
      });
      if (taken)
        return err("That domain is already connected to a status page.");
      const existing = await db.query.statusPageDomain.findFirst({
        columns: { id: true },
        where: eq(statusPageDomain.pageId, pageId),
      });
      if (existing)
        return err("Remove the current domain before adding another.");

      const id = genId("spd");
      await db.insert(statusPageDomain).values({
        id,
        pageId,
        hostname,
        verificationToken: `orvo-verify=${generateRandomString(32)}`,
        createdBy: context.userId,
      });
      logger.info("addStatusPageDomain: domain claim created", {
        pageId,
        domainId: id,
      });
      return ok({ id });
    } catch (error) {
      recordError(error);
      logger.error(
        "addStatusPageDomain: failed to add status page domain",
        error as Error,
      );
      return err("Failed to add the domain.");
    }
  };

export { createAddStatusPageDomain };
