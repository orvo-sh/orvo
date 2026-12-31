import { randomBytes } from "node:crypto";
import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { slackLinkState } from "@repo/db/schema";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { lt } from "drizzle-orm";
import { hashLinkState } from "./shared";

const createCreateLinkUrl =
  ({ db, logger, origin }: { db: DB; logger: Logger; origin: string }) =>
  async (input: {
    teamId: string;
    slackUserId: string;
    organizationId: string;
    appId: string;
    eventId: string;
  }) => {
    try {
      const token = randomBytes(32).toString("base64url");
      await db.transaction(async (tx) => {
        await tx
          .delete(slackLinkState)
          .where(lt(slackLinkState.expiresAt, new Date()));
        await tx.insert(slackLinkState).values({
          stateHash: hashLinkState(token),
          ...input,
          expiresAt: new Date(Date.now() + 15 * 60_000),
        });
      });
      const url = new URL("/integrations/slack/link", origin);
      url.searchParams.set("token", token);
      return ok({ url: url.toString() });
    } catch (error) {
      recordError(error);
      logger.error(
        "createLinkUrl: failed to create account link",
        error as Error,
      );
      return err("Failed to create an account link.");
    }
  };

export { createCreateLinkUrl };
