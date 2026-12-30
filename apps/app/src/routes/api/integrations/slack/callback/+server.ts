import { env } from "$env/dynamic/public";
import { redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET = (async (event) => {
  const code = event.url.searchParams.get("code")?.trim();
  const state = event.url.searchParams.get("state")?.trim();
  const oauthError = event.url.searchParams.get("error")?.trim();

  if (!state) {
    return new Response("Invalid Slack authorization state.", { status: 400 });
  }
  if (!event.locals.auth) {
    throw redirect(
      303,
      `/sign-in?callback=${encodeURIComponent(event.url.pathname + event.url.search)}`,
    );
  }

  const result =
    await event.locals.container.slackIntegrationService.completeOauth(
      { code: code ?? "", state, oauthError },
      { userId: event.locals.auth.user.id },
    );
  if (!result.success) {
    if ("appId" in result && result.appId) {
      throw redirect(
        303,
        `/a/${encodeURIComponent(result.appId)}/settings/integrations/slack?error=${encodeURIComponent(result.error)}`,
      );
    }
    return new Response(result.error, { status: 400 });
  }

  const destination = `/a/${encodeURIComponent(result.data.appId)}/settings/integrations/slack`;
  if (env.PUBLIC_POSTHOG_ENABLED === "true") {
    event.cookies.set("orvo_slack_connected", "1", {
      path: destination,
      maxAge: 120,
      httpOnly: true,
      sameSite: "lax",
      secure: event.url.protocol === "https:",
    });
  }
  throw redirect(303, destination);
}) satisfies RequestHandler;
