import { building, dev } from "$app/environment";
import { env } from "$env/dynamic/private";
import { createServerContainer } from "$lib/server/container";
import { resolveRequestAppContext } from "$lib/server/request-context";
import { ensureWorkersStarted, stopWorkers } from "$lib/server/workers";
import {
  getThemeDocumentAttributes,
  resolveThemeMode,
  themeModeCookieName,
} from "$lib/theme/theme";
import { getDbClient } from "@repo/db";
import { Logger } from "@repo/logger";
import { genId } from "@repo/utils";
import { redirect } from "@sveltejs/kit";
import { svelteKitHandler } from "better-auth/svelte-kit";
import {
  httpServerSpans,
  loggerProvider,
  shutdownTelemetry,
} from "./instrumentation.server";

// Stored integration secrets and auth signatures depend on these, so refuse to start with a guessable value.
for (const name of ["ENCRYPTION_SECRET", "BETTER_AUTH_SECRET"] as const) {
  const value = env[name] ?? "";
  const required = name === "ENCRYPTION_SECRET" || value !== "";
  if (!building && required && value.trim().length < 32) {
    throw new Error(
      `${name} must be at least 32 characters. Generate one with \`openssl rand -hex 32\`.`,
    );
  }
}

// Billing with a missing price or webhook secret fails every sync instead of at startup.
const missingStripeConfig = [
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRO_PRICE_ID",
  "STRIPE_INGEST_OVERAGE_PRICE_ID",
  "STRIPE_SCOUT_OVERAGE_PRICE_ID",
].filter((name) => !env[name]);
if (
  !building &&
  env.ORVO_DEPLOYMENT !== "self-hosted" &&
  env.STRIPE_SECRET_KEY &&
  missingStripeConfig.length
) {
  throw new Error(
    `STRIPE_SECRET_KEY is set, so billing also needs ${missingStripeConfig.join(", ")}.`,
  );
}

const baseLogger = new Logger("Orvo", { pretty: dev, loggerProvider });
void ensureWorkersStarted(baseLogger);

// adapter-node emits this on SIGTERM/SIGINT once in-flight requests have finished.
// Workers, database pools and telemetry timers would otherwise keep the process alive
// until the deploy force-kills it.
const shutdownGlobal = globalThis as typeof globalThis & {
  __orvoShutdownRegistered?: boolean;
};
if (!building && !shutdownGlobal.__orvoShutdownRegistered) {
  shutdownGlobal.__orvoShutdownRegistered = true;
  process.once("sveltekit:shutdown", async () => {
    const shutdownLogger = baseLogger.child("Shutdown");
    // Last resort if something below hangs; stays under the deploy stop timeout.
    setTimeout(() => process.exit(1), 25_000).unref();
    try {
      await stopWorkers();
      await getDbClient(env.POSTGRES_URL).end();
      shutdownLogger.info("Shutdown: workers stopped, exiting");
    } catch (error) {
      shutdownLogger.error("Shutdown: clean shutdown failed", error as Error);
    }
    await shutdownTelemetry();
    process.exit(0);
  });
}

const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const oauthFormEndpoints = new Set([
  "/api/auth/oauth2/introspect",
  "/api/auth/oauth2/revoke",
  "/api/auth/oauth2/token",
]);
const signedFormEndpoints = new Set([
  "/api/integrations/slack/actions",
  "/api/integrations/slack/events",
]);
const formContentTypes = new Set([
  "application/x-www-form-urlencoded",
  "multipart/form-data",
  "text/plain",
]);

const withDefaultMcpResource = (request: Request) => {
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.pathname !== "/api/auth/oauth2/authorize" ||
    url.searchParams.has("resource")
  ) {
    return request;
  }

  url.searchParams.set("resource", `${new URL(env.ORIGIN).origin}/api/mcp`);
  return new Request(url, request);
};

export const handle = async ({ event, resolve }) => {
  if (!event.isSubRequest) {
    httpServerSpans.setRoute(
      event.tracing.root,
      event.request.method,
      event.route.id,
    );
  }
  const contentType =
    event.request.headers
      .get("content-type")
      ?.split(";", 1)[0]
      ?.trim()
      .toLowerCase() ?? "";
  const requestOrigin = event.request.headers.get("origin");
  const isForbiddenCrossSiteForm =
    unsafeMethods.has(event.request.method) &&
    formContentTypes.has(contentType) &&
    requestOrigin !== event.url.origin &&
    !oauthFormEndpoints.has(event.url.pathname) &&
    !signedFormEndpoints.has(event.url.pathname);

  if (isForbiddenCrossSiteForm) {
    const message = `Cross-site ${event.request.method} form submissions are forbidden`;

    if (event.request.headers.get("accept") === "application/json") {
      return Response.json({ message }, { status: 403 });
    }

    return new Response(message, { status: 403 });
  }

  const requestId = genId("req");
  const themeMode = resolveThemeMode(event.cookies.get(themeModeCookieName));

  const logger = baseLogger.child("Orvo", {
    requestId,
    method: event.request.method,
    url: event.url.pathname,
  });

  event.locals.container = createServerContainer(logger);

  event.tracing.root.setAttribute("orvo.request_id", requestId);
  event.tracing.root.setAttribute("http.request.method", event.request.method);
  event.tracing.root.setAttribute("url.path", event.url.pathname);

  const { authService } = event.locals.container;

  const session = await authService.api.getSession({
    headers: event.request.headers,
  });

  if (session) {
    event.locals.auth = {
      session: session.session,
      user: session.user,
    };
  }

  // Data requests can skip the app layout, so app access is enforced here for every app route.
  if (event.route.id?.startsWith("/(dashboard)/a/[app_id]")) {
    if (!event.locals.auth) redirect(302, "/sign-in");
    if (!event.locals.auth.user.emailVerified) {
      redirect(
        302,
        `/verify-email?email=${encodeURIComponent(event.locals.auth.user.email)}`,
      );
    }
    if (!(await resolveRequestAppContext(event)).success) redirect(302, "/");
  }

  const authRequest = withDefaultMcpResource(event.request);
  const response = await svelteKitHandler({
    event:
      authRequest === event.request
        ? event
        : { ...event, request: authRequest },
    resolve: (event) =>
      resolve(event, {
        transformPageChunk: ({ html }) =>
          html.replace(
            '<html lang="en">',
            `<html lang="en"${getThemeDocumentAttributes(themeMode)}>`,
          ),
      }),
    auth: authService,
    building,
  });

  return response;
};
