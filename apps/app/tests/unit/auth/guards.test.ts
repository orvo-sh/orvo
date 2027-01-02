import { redirectToFirstApp } from "$lib/auth-guards";
import { describe, expect, test } from "vitest";

const createEvent = ({
  emailVerified = true,
  organizations = [{ id: "org_1" }],
  access = {
    success: true,
    data: { hasAccess: true, billingStatus: "active" },
  } as unknown,
  apps = { success: true, data: { apps: [{ id: "app_1" }] } } as unknown,
} = {}) =>
  ({
    request: { headers: new Headers() },
    locals: {
      auth: {
        session: { activeOrganizationId: "org_1" },
        user: { id: "usr_1", email: "a+b@x.co", emailVerified },
      },
      container: {
        authService: { api: { listOrganizations: async () => organizations } },
        billingService: { getOrganizationAccessState: async () => access },
        appService: { listApps: async () => apps },
      },
    },
  }) as never;

describe("where a signed-in user lands", () => {
  test.each([
    ["their first app", {}, "/a/app_1"],
    [
      "email verification",
      { emailVerified: false },
      "/verify-email?email=a%2Bb%40x.co",
    ],
    ["organization setup", { organizations: [] }, "/organizations/setup"],
    [
      "the organization picker when the active one is gone",
      { organizations: [{ id: "org_2" }] },
      "/organizations",
    ],
    [
      "plan selection without access",
      {
        access: {
          success: true,
          data: { hasAccess: false, billingStatus: null },
        },
      },
      "/organizations/plan",
    ],
    [
      "app creation only when there are no apps",
      { apps: { success: true, data: { apps: [] } } },
      "/apps/new",
    ],
  ])("%s", async (_name, state, location) => {
    await expect(redirectToFirstApp(createEvent(state))).rejects.toMatchObject({
      status: 302,
      location,
    });
  });

  test("a failed app lookup is an error, not an empty organization", async () => {
    await expect(
      redirectToFirstApp(
        createEvent({ apps: { success: false, error: "Database down." } }),
      ),
    ).rejects.toMatchObject({ status: 500 });
  });
});
