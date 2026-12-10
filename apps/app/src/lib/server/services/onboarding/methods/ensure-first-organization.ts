import { recordError } from "$lib/instrumentation";
import { eq, sql, type DB } from "@repo/db";
import { member, organization, user } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, genId, ok } from "@repo/utils";

const createEnsureFirstOrganization =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (context: { userId: string }) => {
    try {
      const result = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`first-organization:${context.userId}`}))`,
        );

        const currentUser = await tx.query.user.findFirst({
          where: eq(user.id, context.userId),
        });
        if (!currentUser?.emailVerified) {
          return err("Verify your email before creating an organization.");
        }

        // Identify the initial org on retries, even if its display name changes.
        const slugPrefix = `personal-${context.userId}-`;
        const memberships = await tx.query.member.findMany({
          where: eq(member.userId, context.userId),
          with: { organization: true },
        });
        if (memberships.length > 0) {
          const initial = memberships.find(
            (membership) =>
              membership.role === "owner" &&
              membership.organization.slug.startsWith(slugPrefix),
          );
          return ok({ id: initial?.organizationId ?? null, created: false });
        }

        const firstName = currentUser.name.trim().split(/\s+/)[0]?.slice(0, 58);
        const id = genId("org");
        await tx.insert(organization).values({
          id,
          name: firstName
            ? `${firstName}${/s$/i.test(firstName) ? "'" : "'s"} Org`
            : "My Org",
          slug: `${slugPrefix}${id}`,
        });
        await tx.insert(member).values({
          id: genId("memb"),
          organizationId: id,
          userId: context.userId,
          role: "owner",
          appAccessMode: "all",
          createdAt: new Date(),
        });
        return ok({ id, created: true });
      });

      if (result.success && result.data.created) {
        logger.info("ensureFirstOrganization: first organization created", {
          organizationId: result.data.id,
          userId: context.userId,
        });
      }
      return result;
    } catch (error) {
      recordError(error);
      logger.error(
        "ensureFirstOrganization: failed to create first organization",
        error as Error,
      );
      return err("Failed to set up your organization. Please try again.");
    }
  };

export { createEnsureFirstOrganization };
