import type { DB } from "@repo/db";
import { app, member, memberAppAccess } from "@repo/db/schema";
import { and, eq, exists, or, isNull, sql } from "drizzle-orm";

const appAccessCondition = (
  db: DB,
  context: { organizationId: string; userId: string },
) =>
  sql<boolean>`${isNull(app.deletionRequestedAt)} AND ${exists(
    db
      .select({ id: member.id })
      .from(member)
      .where(
        and(
          eq(member.organizationId, context.organizationId),
          eq(member.userId, context.userId),
          or(
            eq(member.appAccessMode, "all"),
            exists(
              db
                .select({ appId: memberAppAccess.appId })
                .from(memberAppAccess)
                .where(
                  and(
                    eq(memberAppAccess.memberId, member.id),
                    eq(memberAppAccess.appId, app.id),
                  ),
                ),
            ),
          ),
        ),
      ),
  )}`;

const isAppNameConflict = (error: unknown) => {
  let current = error;

  while (current && typeof current === "object") {
    const constraint =
      "constraint_name" in current
        ? current.constraint_name
        : "constraint" in current
          ? current.constraint
          : undefined;

    if (
      "code" in current &&
      current.code === "23505" &&
      constraint === "app_org_name_uidx"
    ) {
      return true;
    }

    if (
      "message" in current &&
      typeof current.message === "string" &&
      current.message.includes(
        "duplicate key value violates unique constraint",
      ) &&
      current.message.includes('"app_org_name_uidx"')
    ) {
      return true;
    }

    current = "cause" in current ? current.cause : null;
  }

  return false;
};

export { isAppNameConflict, appAccessCondition };
