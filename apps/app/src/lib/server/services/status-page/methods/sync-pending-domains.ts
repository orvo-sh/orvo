import { recordError } from "$lib/instrumentation";
import { statusPageDomain } from "@repo/db/schema";
import { and, eq, inArray, lt } from "drizzle-orm";

import { type StatusPageDeps, advanceDomain } from "./shared";

/** Claims that never become active are dropped, so an abandoned one can't be finished later. */
const CLAIM_EXPIRES_MS = 7 * 24 * 3600 * 1000;

/** How often the publisher re-checks DNS and certificates for a pending domain. */
const RECHECK_MS = 2 * 60_000;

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

export { syncPendingDomains };
