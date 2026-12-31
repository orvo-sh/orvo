import { recordError } from "$lib/instrumentation";
import { statusPageDomain } from "@repo/db/schema";
import { statusKeys } from "@repo/uptime-core";
import { err, generateRandomString, genId, ok } from "@repo/utils";
import { and, eq, inArray, lt } from "drizzle-orm";
import { z } from "zod";

import { challengeName, describeCustomHostname, lookupTxt } from "../domains";
import { addStatusPageDomainInputSchema, statusPageIdSchema } from "../schema";
import { bumpStatusPage, loadOwnedPage } from "../shared";
import type { StatusPageDeps } from "./pages";

/** Claims that never become active are dropped, so an abandoned one can't be finished later. */
const CLAIM_EXPIRES_MS = 7 * 24 * 3600 * 1000;
/** How often the publisher re-checks DNS and certificates for a pending domain. */
const RECHECK_MS = 2 * 60_000;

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
      logger.error("Failed to add status page domain", error as Error);
      return err("Failed to add the domain.");
    }
  };

/**
 * Moves one domain forward: TXT proof → Cloudflare custom hostname → active. Safe to repeat; the
 * publisher calls it for every pending domain, and the Verify button calls it right away.
 */
const advanceDomain = async (
  deps: StatusPageDeps,
  domain: typeof statusPageDomain.$inferSelect,
  now: Date,
): Promise<(typeof statusPageDomain.$inferSelect)["status"]> => {
  const { db, cloudflare } = deps;
  const set = (fields: Partial<typeof statusPageDomain.$inferInsert>) =>
    db
      .update(statusPageDomain)
      .set({ lastCheckedAt: now, ...fields })
      .where(eq(statusPageDomain.id, domain.id));

  if (domain.status === "pending_verification") {
    const records = await lookupTxt(challengeName(domain.hostname));
    if (!records.includes(domain.verificationToken)) {
      await set({
        statusDetail:
          "TXT record not found yet. DNS changes can take a few minutes.",
      });
      return domain.status;
    }
    if (!cloudflare) {
      // Self-hosted: the operator's own proxy serves the hostname, so ownership is all we check.
      await set({
        status: "active",
        statusDetail: null,
        verifiedAt: now,
        activatedAt: now,
      });
      await bumpStatusPage(db, domain.pageId);
      return "active";
    }
    const created = await cloudflare.ensure(domain.hostname);
    await set({
      status: "pending_ssl",
      verifiedAt: now,
      cloudflareHostnameId: created.id,
      statusDetail: describeCustomHostname(created),
    });
    return "pending_ssl";
  }

  if (
    domain.status === "pending_ssl" &&
    cloudflare &&
    domain.cloudflareHostnameId
  ) {
    const hostname = await cloudflare.get(domain.cloudflareHostnameId);
    if (hostname.status === "active" && hostname.ssl?.status === "active") {
      await set({ status: "active", statusDetail: null, activatedAt: now });
      await bumpStatusPage(db, domain.pageId);
      return "active";
    }
    await set({ statusDetail: describeCustomHostname(hostname) });
  }
  return domain.status;
};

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
      deps.logger.error("Failed to verify status page domain", error as Error);
      return err("Couldn't check the domain right now. Try again in a minute.");
    }
  };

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
      logger.error("Failed to remove status page domain", error as Error);
      return err("Failed to remove the domain. Try again.");
    }
  };

/** Publisher step: advance pending domains and expire stale claims. */
const syncPendingDomains = async (deps: StatusPageDeps, now: Date) => {
  const { db, cloudflare, logger } = deps;
  const pending = await db.query.statusPageDomain.findMany({
    where: inArray(statusPageDomain.status, [
      "pending_verification",
      "pending_ssl",
    ]),
  });
  let activated = 0;
  for (const domain of pending) {
    if (now.getTime() - domain.createdAt.getTime() > CLAIM_EXPIRES_MS) {
      if (cloudflare && domain.cloudflareHostnameId) {
        await cloudflare
          .remove(domain.cloudflareHostnameId)
          .catch((error: unknown) => recordError(error));
      }
      await db
        .update(statusPageDomain)
        .set({
          status: "expired",
          statusDetail: "Not set up within 7 days.",
          cloudflareHostnameId: null,
        })
        .where(
          and(
            eq(statusPageDomain.id, domain.id),
            lt(statusPageDomain.createdAt, now),
          ),
        );
      continue;
    }
    if (
      domain.lastCheckedAt &&
      now.getTime() - domain.lastCheckedAt.getTime() < RECHECK_MS
    )
      continue;
    try {
      if ((await advanceDomain(deps, domain, now)) === "active") activated += 1;
    } catch (error) {
      recordError(error);
      logger.warn("syncPendingDomains: domain check failed", {
        domainId: domain.id,
      });
    }
  }
  return { pending: pending.length, activated };
};

export {
  createAddStatusPageDomain,
  createRemoveStatusPageDomain,
  createVerifyStatusPageDomain,
  syncPendingDomains,
};
