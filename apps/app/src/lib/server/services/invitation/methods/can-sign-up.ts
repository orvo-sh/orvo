import type { DB } from "@repo/db";
import { and, eq, gt, sql } from "@repo/db";
import { invitation, user } from "@repo/db/schema";

/**
 * On an invite-only deployment the first account sets it up, and every later one needs a
 * pending invitation for its address.
 */
const createCanSignUp =
  ({ db, config }: { db: DB; config: { inviteOnly: boolean } }) =>
  async (input: {
    email: string;
    emailProven: boolean;
    invitationId: string | null;
  }) => {
    if (!config.inviteOnly) return true;

    const [existingUser] = await db.select({ id: user.id }).from(user).limit(1);
    if (!existingUser) return true;
    if (!input.emailProven && !input.invitationId) return false;

    const [invited] = await db
      .select({ id: invitation.id })
      .from(invitation)
      .where(
        and(
          eq(sql`lower(${invitation.email})`, input.email.toLowerCase()),
          eq(invitation.status, "pending"),
          gt(invitation.expiresAt, new Date()),
          input.emailProven || !input.invitationId
            ? undefined
            : eq(invitation.id, input.invitationId),
        ),
      )
      .limit(1);
    return Boolean(invited);
  };

export { createCanSignUp };
