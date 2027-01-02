import type { DB } from "@repo/db";
import { statusPageDomain, statusPagePost } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import type { Storage } from "@repo/storage";
import { eq } from "drizzle-orm";
import type { CloudflareSaas } from "../domains";
import { bumpStatusPage, type StatusPagesConfig } from "../shared";
import { challengeName, describeCustomHostname, lookupTxt } from "../domains";

type StatusPageDeps = {
  db: DB;
  logger: Logger;
  storage: Storage | null;
  cloudflare: CloudflareSaas | null;
  config: StatusPagesConfig;
};

const describePublishState = (page: {
  visibility: "draft" | "public";
  revision: number;
  publishedRevision: number;
  publishedAt: Date | null;
}) =>
  page.visibility === "draft"
    ? ("draft" as const)
    : page.publishedAt && page.publishedRevision >= page.revision
      ? ("live" as const)
      : ("publishing" as const);

const closedStatuses = new Set(["resolved", "completed"]);

const loadOwnedPost = async (
  db: StatusPageDeps["db"],
  postId: string,
  appId: string,
) => {
  const post = await db.query.statusPagePost.findFirst({
    where: eq(statusPagePost.id, postId),
    with: { page: { columns: { id: true, appId: true } } },
  });
  return post && post.page.appId === appId ? post : null;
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

export {
  describePublishState,
  closedStatuses,
  loadOwnedPost,
  advanceDomain,
  type StatusPageDeps,
};
