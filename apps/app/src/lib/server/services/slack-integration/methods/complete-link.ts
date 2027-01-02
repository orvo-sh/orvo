import { createCanAccessApp } from "../../app/methods/can-access-app";
import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { member, slackLinkState, slackUserLink } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, genId, ok } from "@repo/utils";
import { and, eq, gt } from "drizzle-orm";
import { hashLinkState } from "./shared";

const createCompleteLink =
  ({ db, logger }: { db: DB; logger: Logger }) =>
  async (input: { token: string }, context: { userId: string }) => {
    try {
      const state = await db.query.slackLinkState.findFirst({
        where: and(
          eq(slackLinkState.stateHash, hashLinkState(input.token)),
          gt(slackLinkState.expiresAt, new Date()),
        ),
      });
      if (!state) return err("This Slack account link has expired.");

      const currentMember = await db.query.member.findFirst({
        where: and(
          eq(member.organizationId, state.organizationId),
          eq(member.userId, context.userId),
        ),
      });
      if (
        !currentMember ||
        !(await createCanAccessApp({ db })(
          { id: state.appId },
          { organizationId: state.organizationId, userId: context.userId },
        ))
      ) {
        return err("Your Orvo account cannot access this Slack integration.");
      }

      await db.transaction(async (tx) => {
        await tx
          .insert(slackUserLink)
          .values({
            id: genId("slul"),
            teamId: state.teamId,
            slackUserId: state.slackUserId,
            userId: context.userId,
          })
          .onConflictDoUpdate({
            target: [slackUserLink.teamId, slackUserLink.slackUserId],
            set: { userId: context.userId, updatedAt: new Date() },
          });
        await tx
          .delete(slackLinkState)
          .where(eq(slackLinkState.stateHash, state.stateHash));
      });

      logger.info("completeLink: Slack account linked", {
        appId: state.appId,
        organizationId: state.organizationId,
        userId: context.userId,
        teamId: state.teamId,
      });
      return ok({ eventId: state.eventId, appId: state.appId });
    } catch (error) {
      recordError(error);
      logger.error("completeLink: failed to link Slack user", error as Error);
      return err("Failed to link your Slack account.");
    }
  };

export { createCompleteLink };
