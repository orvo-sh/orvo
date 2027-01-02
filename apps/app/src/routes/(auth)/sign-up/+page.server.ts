import { getFriendlyAuthErrorMessage } from "$lib/auth-errors";
import { getInvitationIdFromPath } from "$lib/server/auth";
import type { PageServerLoad } from "./$types";

export const load = (async (event) => {
  const code = event.url.searchParams.get("error");
  const description = event.url.searchParams.get("error_description");
  const fallbackCallback =
    event.url.searchParams.has("client_id") &&
    event.url.searchParams.has("response_type")
      ? `/api/auth/oauth2/authorize?${event.url.searchParams.toString()}`
      : "/";
  const rawCallback = event.url.searchParams.get("callback");
  let callback = fallbackCallback;

  if (rawCallback) {
    try {
      const callbackUrl = new URL(rawCallback, event.url.origin);

      if (callbackUrl.origin === event.url.origin) {
        callback = `${callbackUrl.pathname}${callbackUrl.search}${callbackUrl.hash}`;
      }
    } catch {
      callback = fallbackCallback;
    }
  }

  const invitationEmail = event.url.searchParams.get("email") ?? "";

  return {
    invitationRequired:
      !(await event.locals.container.invitationService.canSignUp({
        email: invitationEmail,
        emailProven: false,
        invitationId: getInvitationIdFromPath(callback),
      })),
    callback,
    invitationEmail,
    error: code
      ? (getFriendlyAuthErrorMessage(code) ??
        description ??
        "Unable to continue with GitHub right now. Please try again.")
      : "",
  };
}) satisfies PageServerLoad;
