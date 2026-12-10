import { expect, test, vi } from "vitest";
import { ok, err } from "@repo/utils";
import type { RequestEvent } from "@sveltejs/kit";
import { resolveRequestAppContext } from "$lib/server/request-context";

test("shares authorization only within a request and rechecks permissions on the next request", async () => {
  const getApp = vi.fn().mockResolvedValue(ok({ app: { id: "app_a" } }));
  const event = {
    params: { app_id: "app_a" },
    locals: {
      container: { appService: { getApp } },
      auth: {
        session: { activeOrganizationId: "org_a" },
        user: { id: "user_a" },
      },
    },
  } as unknown as RequestEvent;
  const [one, two] = await Promise.all([
    resolveRequestAppContext(event),
    resolveRequestAppContext(event),
  ]);
  expect(one).toEqual(two);
  expect(one.success).toBe(true);
  expect(getApp).toHaveBeenCalledExactlyOnceWith(
    { id: "app_a" },
    { organizationId: "org_a", userId: "user_a" },
  );
  getApp.mockResolvedValue(err("You do not have access to this app."));
  const next = { ...event, locals: { ...event.locals } };
  expect(await resolveRequestAppContext(next)).toMatchObject({
    success: false,
  });
  expect(getApp).toHaveBeenCalledTimes(2);
});

test("does not reuse a context when the active organization or app changes", async () => {
  const getApp = vi.fn().mockResolvedValue(ok({ app: { id: "app_a" } }));
  const event = {
    params: { app_id: "app_a" },
    locals: {
      container: { appService: { getApp } },
      auth: {
        session: { activeOrganizationId: "org_a" },
        user: { id: "user_a" },
      },
    },
  } as unknown as RequestEvent;
  await resolveRequestAppContext(event);
  event.locals.auth!.session.activeOrganizationId = "org_b";
  await resolveRequestAppContext(event);
  event.params.app_id = "app_b";
  await resolveRequestAppContext(event);
  expect(getApp).toHaveBeenCalledTimes(3);
});
