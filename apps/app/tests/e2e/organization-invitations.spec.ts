import { expect, test } from "@playwright/test";
import { getDb } from "@repo/db";
import { app, user } from "@repo/db/schema";
import { genId } from "@repo/utils";
import { and, eq } from "drizzle-orm";

test.use({ storageState: "tests/.auth/full-user.json" });

for (const accessMode of ["all", "selected"] as const) {
  test(`an accepted ${accessMode} invitation appears only under active members`, async ({
    browser,
    page,
  }) => {
    const db = getDb(process.env.POSTGRES_URL!);
    const owner = await db.query.user.findFirst({
      where: eq(user.email, "setup-full-user@test-accounts.orvo.sh"),
    });
    expect(owner).toBeDefined();
    const organizationMembership = await db.query.member.findFirst({
      where: ({ userId, role }, { eq }) =>
        and(eq(userId, owner!.id), eq(role, "owner")),
    });
    expect(organizationMembership?.appAccessMode).toBe("all");

    const appId = genId("app");
    const otherAppId = genId("app");
    const organizationId = organizationMembership!.organizationId;
    await db.insert(app).values({
      id: appId,
      organizationId,
      name: `Invitation test app ${appId}`,
      createdBy: owner!.id,
      updatedBy: owner!.id,
    });
    await db.insert(app).values({
      id: otherAppId,
      organizationId,
      name: `Other invitation app ${otherAppId}`,
      createdBy: owner!.id,
      updatedBy: owner!.id,
    });

    const email = `${crypto.randomUUID()}@test-accounts.orvo.sh`;
    const password = "VeryS3cure!";
    await page.goto(`/a/${appId}/settings/organization/members?invite=1`);
    const dialog = page.getByRole("dialog", { name: "Invite member" });
    await dialog.getByLabel("Email").fill(email);
    await dialog.getByRole("button", { name: "Role", exact: true }).click();
    await page.getByRole("option", { name: "Admin", exact: true }).click();
    if (accessMode === "selected") {
      await dialog
        .getByRole("button", { name: "App access", exact: true })
        .click();
      await page
        .getByRole("option", { name: "Selected apps", exact: true })
        .click();
      await dialog.getByRole("button", { name: "Send invite" }).click();
      await expect(
        dialog.getByText("Select at least one app for this invitation."),
      ).toBeVisible();
      await dialog
        .getByRole("button", { name: "Selected apps", exact: true })
        .click();
      await page
        .getByRole("option", {
          name: `Invitation test app ${appId}`,
          exact: true,
        })
        .click();
      await page.keyboard.press("Escape");
    }
    await dialog.getByRole("button", { name: "Send invite" }).click();

    const active = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Active members" }),
    });
    const pending = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Pending invitations" }),
    });
    await expect(pending.getByText(email, { exact: true })).toBeVisible();

    const invite = await db.query.invitation.findFirst({
      where: (invitation, { eq }) =>
        and(
          eq(invitation.organizationId, organizationId),
          eq(invitation.email, email),
        ),
    });
    expect(invite).toBeDefined();

    const invitee = await browser.newContext({
      baseURL: new URL(page.url()).origin,
    });
    try {
      const signup = await invitee.request.post("/api/auth/sign-up/email", {
        data: { email, name: "Invitation Test User", password },
      });
      expect(signup.ok()).toBeTruthy();

      // Set up a verified test account before exercising the real invite page.
      await db
        .update(user)
        .set({ emailVerified: true })
        .where(eq(user.email, email));
      const signIn = await invitee.request.post("/api/auth/sign-in/email", {
        data: { email, password },
      });
      expect(signIn.ok()).toBeTruthy();

      const inviteePage = await invitee.newPage();
      await inviteePage.goto(`/invite/${invite!.id}`);
      const [acceptResponse] = await Promise.all([
        inviteePage.waitForResponse(
          (response) =>
            response.request().method() === "POST" &&
            new URL(response.url()).pathname ===
              "/api/auth/organization/accept-invitation",
        ),
        inviteePage.getByRole("button", { name: "Accept invitation" }).click(),
      ]);
      if (!acceptResponse.ok()) {
        throw new Error(
          `Accept invitation returned ${acceptResponse.status()}: ${await acceptResponse.text()}`,
        );
      }
      await expect(inviteePage).toHaveURL(/\/a\/[^/]+/);
      await inviteePage.goto("/a/" + appId + "/logs");
      await expect(inviteePage).toHaveURL(new RegExp("/a/" + appId + "/logs$"));
      await expect(inviteePage.getByTestId("logs-table")).toBeVisible();

      await inviteePage.goto("/a/" + otherAppId + "/logs");
      if (accessMode === "selected") {
        await expect(inviteePage).toHaveURL(
          new RegExp("/a/" + appId + "(?:/|$)"),
        );
        await expect(inviteePage).not.toHaveURL(
          new RegExp("/a/" + otherAppId + "(?:/|$)"),
        );
        // A data request can ask SvelteKit to skip both guarding layouts and run only the page load.
        const anonymous = await browser.newContext({
          baseURL: new URL(page.url()).origin,
          storageState: { cookies: [], origins: [] },
        });
        try {
          for (const request of [invitee.request, anonymous.request]) {
            const response = await request.get(
              `/a/${otherAppId}/logs/__data.json?x-sveltekit-invalidated=001`,
            );
            expect(await response.json()).toMatchObject({ type: "redirect" });
          }
        } finally {
          await anonymous.close();
        }
      } else {
        await expect(inviteePage).toHaveURL(
          new RegExp("/a/" + otherAppId + "/logs$"),
        );
        await expect(inviteePage.getByTestId("logs-table")).toBeVisible();
      }

      const accepted = await db.query.invitation.findFirst({
        where: (invitation, { eq }) => eq(invitation.id, invite!.id),
      });
      expect(accepted?.status).toBe("accepted");

      const inviteeUser = await db.query.user.findFirst({
        where: eq(user.email, email),
      });
      expect(inviteeUser).toBeDefined();
      const membership = await db.query.member.findFirst({
        where: (member, { eq }) =>
          and(
            eq(member.organizationId, organizationId),
            eq(member.userId, inviteeUser!.id),
          ),
      });
      expect(membership?.role).toBe("admin");
      expect(membership?.appAccessMode).toBe(accessMode);
      const grants = await db.query.memberAppAccess.findMany({
        where: (grant, { eq }) => eq(grant.memberId, membership!.id),
      });
      expect(grants.map((grant) => grant.appId)).toEqual(
        accessMode === "selected" ? [appId] : [],
      );

      await page.reload();
      await expect(
        active.getByText(`${email} · admin`, { exact: true }),
      ).toBeVisible();
      await expect(pending.getByText(email, { exact: true })).toHaveCount(0);
    } finally {
      await invitee.close();
    }
  });
}
