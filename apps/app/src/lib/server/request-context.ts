import type { RequestEvent } from "@sveltejs/kit";

const getActiveOrganizationId = (event: RequestEvent) => {
  const auth = event.locals.auth;

  if (
    !auth ||
    !("activeOrganizationId" in auth.session) ||
    typeof auth.session.activeOrganizationId !== "string" ||
    auth.session.activeOrganizationId.length === 0
  ) {
    return null;
  }

  return auth.session.activeOrganizationId;
};

const loadRequestAppContext = async (event: RequestEvent) => {
  const organizationId = getActiveOrganizationId(event);
  const appId = event.params.app_id;

  if (!organizationId || !appId) {
    return {
      success: false as const,
      error: "App context is missing.",
    };
  }

  if (!event.locals.auth)
    return {
      success: false as const,
      error: "You do not have access to this app.",
    };

  const userId = event.locals.auth.user.id;
  const appResult = await event.locals.container.appService.getApp(
    { id: appId },
    { organizationId, userId },
  );
  if (!appResult.success) {
    return appResult;
  }

  return {
    success: true as const,
    data: {
      organizationId,
      appId,
      userId,
      app: appResult.data.app,
    },
  };
};

const contexts = new WeakMap<
  App.Locals,
  Map<string, ReturnType<typeof loadRequestAppContext>>
>();
const resolveRequestAppContext = (event: RequestEvent) => {
  const key = JSON.stringify([
    getActiveOrganizationId(event),
    event.params.app_id,
    event.locals.auth?.user.id,
  ]);
  let requests = contexts.get(event.locals);
  if (!requests) contexts.set(event.locals, (requests = new Map()));
  let result = requests.get(key);
  if (!result) requests.set(key, (result = loadRequestAppContext(event)));
  return result;
};

export { getActiveOrganizationId, resolveRequestAppContext };
