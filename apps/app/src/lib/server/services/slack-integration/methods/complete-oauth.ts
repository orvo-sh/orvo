import { recordError } from "$lib/instrumentation";
import type { DB } from "@repo/db";
import { app, notificationDestination, slackOauthState } from "@repo/db/schema";
import type { Encryption } from "@repo/encryption";
import type { Logger } from "@repo/logger";
import { err, genId, ok } from "@repo/utils";
import { and, eq, gt } from "drizzle-orm";

import { appAccessCondition } from "../../app/methods/shared";
import { slackOauthResponseSchema } from "../schema";
import { hashSlackOauthState } from "../shared";

const createCompleteOauth =
  ({
    db,
    encryption,
    logger,
    config,
  }: {
    db: DB;
    encryption: Encryption;
    logger: Logger;
    config: { clientId: string; clientSecret: string; redirectUri: string };
  }) =>
  async (
    input: { code: string; state: string; oauthError?: string | null },
    context: { userId: string },
  ) => {
    if (!config.clientId || !config.clientSecret) {
      return err("Slack is not configured.");
    }

    try {
      const [oauthState] = await db
        .delete(slackOauthState)
        .where(
          and(
            eq(slackOauthState.stateHash, hashSlackOauthState(input.state)),
            eq(slackOauthState.userId, context.userId),
            gt(slackOauthState.expiresAt, new Date()),
          ),
        )
        .returning();

      if (!oauthState)
        return err("Slack authorization expired. Please try again.");

      const [currentApp] = await db
        .select({ id: app.id })
        .from(app)
        .where(
          and(
            eq(app.id, oauthState.appId),
            eq(app.organizationId, oauthState.organizationId),
            appAccessCondition(db, {
              organizationId: oauthState.organizationId,
              userId: oauthState.userId,
            }),
          ),
        )
        .limit(1);

      if (!currentApp) {
        return {
          success: false as const,
          error: "You no longer have access to this app.",
          appId: oauthState.appId,
        };
      }

      if (input.oauthError || !input.code) {
        return {
          success: false as const,
          error:
            input.oauthError === "access_denied"
              ? "Slack connection was cancelled."
              : "Slack could not complete the connection.",
          appId: oauthState.appId,
        };
      }

      const response = await fetch("https://slack.com/api/oauth.v2.access", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          code: input.code,
          redirect_uri: config.redirectUri,
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      const parsed = slackOauthResponseSchema.safeParse(body);

      if (!response.ok || !parsed.success) {
        logger.warn("completeOauth: Slack rejected OAuth exchange", {
          httpStatus: response.status,
          slackError:
            body && typeof body === "object" && "error" in body
              ? String(body.error)
              : "invalid_response",
        });
        return {
          success: false as const,
          error: "Slack could not complete the connection.",
          appId: oauthState.appId,
        };
      }

      const existing = await db.query.notificationDestination.findFirst({
        where: and(
          eq(notificationDestination.appId, oauthState.appId),
          eq(notificationDestination.kind, "slack"),
        ),
      });
      const destinationId = existing?.id ?? genId("ntds");
      const values = {
        name: existing?.name ?? `Slack · ${parsed.data.team.name}`,
        kind: "slack" as const,
        isEnabled: true,
        webhookUrl: null,
        webhookHeadersEncrypted: null,
        emailRecipients: [],
        slackTeamId: parsed.data.team.id,
        slackTeamName: parsed.data.team.name,
        slackChannelId: existing?.slackChannelId ?? null,
        slackChannelName: existing?.slackChannelName ?? null,
        slackBotTokenEncrypted: encryption.encrypt(parsed.data.access_token),
        slackBotUserId: parsed.data.bot_user_id,
        slackScopes: parsed.data.scope
          .split(",")
          .map((scope) => scope.trim())
          .filter(Boolean),
        updatedBy: oauthState.userId,
      };

      if (existing) {
        await db
          .update(notificationDestination)
          .set(values)
          .where(eq(notificationDestination.id, existing.id));
      } else {
        await db.insert(notificationDestination).values({
          id: destinationId,
          appId: oauthState.appId,
          ...values,
          createdBy: oauthState.userId,
        });
      }

      logger.info("completeOauth: Slack connected", {
        appId: oauthState.appId,
        organizationId: oauthState.organizationId,
        userId: oauthState.userId,
        destinationId,
        teamId: parsed.data.team.id,
      });
      return ok({ appId: oauthState.appId, destinationId });
    } catch (error) {
      recordError(error);
      logger.error(
        "completeOauth: failed to complete Slack OAuth",
        error as Error,
      );
      return err("Failed to connect Slack.");
    }
  };

export { createCompleteOauth };
