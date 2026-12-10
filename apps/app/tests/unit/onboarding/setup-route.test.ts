import { describe, expect, test, vi } from "vitest";
import { load } from "../../../src/routes/organizations/setup/+page.server";

const createEvent = () => ({
  request: new Request("https://orvo.test/organizations/setup"),
  locals: {
    auth: { user: { id: "usr_test", emailVerified: true } },
    container: {
      onboardingService: {
        ensureFirstOrganization: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: "org_test" } }),
      },
      authService: {
        api: { setActiveOrganization: vi.fn().mockResolvedValue({}) },
      },
      billingService: {
        getBillingState: vi
          .fn()
          .mockResolvedValue({
            success: true,
            data: { billingPlan: null, trialStart: null },
          }),
        startFreeTrial: vi.fn().mockResolvedValue({ success: true }),
        getOrganizationAccessState: vi
          .fn()
          .mockResolvedValue({ success: true, data: { hasAccess: true } }),
      },
    },
  },
});

describe("initial organization setup", () => {
  test("activates the organization, starts the trial, and skips to app creation", async () => {
    const event = createEvent();
    await expect(load(event as never)).rejects.toMatchObject({
      status: 302,
      location: "/apps/new?trial=started",
    });
    expect(
      event.locals.container.authService.api.setActiveOrganization,
    ).toHaveBeenCalledWith({
      headers: event.request.headers,
      body: { organizationId: "org_test" },
    });
    expect(
      event.locals.container.billingService.startFreeTrial,
    ).toHaveBeenCalledWith(
      { plan: "pro" },
      { organizationId: "org_test", userId: "usr_test" },
    );
  });

  test("does not restart an existing trial", async () => {
    const event = createEvent();
    event.locals.container.billingService.getBillingState.mockResolvedValue({
      success: true,
      data: { billingPlan: "pro", trialStart: new Date() },
    });
    await expect(load(event as never)).rejects.toMatchObject({
      status: 302,
      location: "/",
    });
    expect(
      event.locals.container.billingService.startFreeTrial,
    ).not.toHaveBeenCalled();
  });

  test("fails visibly on a trial failure so the setup URL can be retried", async () => {
    const event = createEvent();
    event.locals.container.billingService.startFreeTrial.mockResolvedValue({
      success: false,
      error: "Trial unavailable",
    });
    event.locals.container.billingService.getOrganizationAccessState.mockResolvedValue(
      { success: true, data: { hasAccess: false } },
    );
    await expect(load(event as never)).rejects.toMatchObject({ status: 503 });
  });

  test("accepts a trial started by a concurrent setup request", async () => {
    const event = createEvent();
    event.locals.container.billingService.startFreeTrial.mockResolvedValue({
      success: false,
      error: "Already started",
    });
    await expect(load(event as never)).rejects.toMatchObject({
      status: 302,
      location: "/apps/new?trial=started",
    });
  });

  test("existing team members continue to organization selection", async () => {
    const event = createEvent();
    event.locals.container.onboardingService.ensureFirstOrganization.mockResolvedValue(
      { success: true, data: { id: null } },
    );
    await expect(load(event as never)).rejects.toMatchObject({
      status: 302,
      location: "/organizations",
    });
    expect(
      event.locals.container.billingService.startFreeTrial,
    ).not.toHaveBeenCalled();
  });
});
