import { redirectToFirstApp } from "$lib/auth-guards";
import { redirect } from "@sveltejs/kit";
import type { LayoutServerLoad } from "./$types";

export const load = (async (event) => {
  if (["/forgot-password", "/reset-password"].includes(event.url.pathname)) {
    if (
      event.url.pathname === "/forgot-password" &&
      !event.locals.container.capabilities.email
    ) {
      redirect(302, "/sign-in");
    }
    return;
  }

  const auth = event.locals.auth;
  const email = event.url.searchParams.get("email");
  const isVerifyEmail = event.url.pathname === "/verify-email";

  if (!auth) {
    if (isVerifyEmail && !email) redirect(302, "/");
    return;
  }
  if (!auth.user.emailVerified && isVerifyEmail && email === auth.user.email) {
    return;
  }

  await redirectToFirstApp(event);
}) satisfies LayoutServerLoad;
