import { expect, test } from "@playwright/test";
import { getDb } from "@repo/db";
import { member, user } from "@repo/db/schema";
import { eq } from "drizzle-orm";

test("signup and verification skip organization naming and activate the first organization", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const email = `${crypto.randomUUID()}@test-accounts.orvo.sh`;
  const db = getDb(process.env.POSTGRES_URL!);
  await page.goto("/sign-up");
  await page.waitForLoadState("networkidle");
  await page.locator("#sign-up-name").fill("  James   Smith  ");
  await page.locator("#sign-up-email").fill(email);
  await page.locator("#sign-up-password").fill("VeryS3cure!");
  await page.locator("#sign-up-submit-button").click();
  await expect(page).toHaveURL(/\/verify-email/);

  let otp: string | undefined;
  await expect
    .poll(async () => {
      const verification = await db.query.verification.findFirst({
        where: ({ identifier }, { like }) =>
          like(identifier, `%email-verification-otp-${email}`),
      });
      otp = verification?.value.split(":")[0];
      return otp?.length;
    })
    .toBe(6);
  await page.locator("#verify-email-form input").fill(otp!);
  await page.locator("#verify-email-submit-button").click();
  await expect(page).toHaveURL(/\/apps\/new(?:\?|$)/);
  await expect(page.locator("#app-name")).toBeVisible();

  const signedUpUser = await db.query.user.findFirst({
    where: eq(user.email, email),
  });
  expect(signedUpUser?.emailVerified).toBe(true);
  const memberships = await db.query.member.findMany({
    where: eq(member.userId, signedUpUser!.id),
    with: { organization: true },
  });
  expect(memberships).toHaveLength(1);
  expect(memberships[0]).toMatchObject({
    role: "owner",
    appAccessMode: "all",
    organization: { name: "James' Org" },
  });
  const sessionResponse = await page.request.get("/api/auth/get-session");
  expect((await sessionResponse.json()).session.activeOrganizationId).toBe(
    memberships[0]!.organizationId,
  );

  await page.goto("/organizations/setup");
  await expect(page).toHaveURL(/\/apps\/new(?:\?|$)/);
  expect(
    await db.query.member.findMany({
      where: eq(member.userId, signedUpUser!.id),
    }),
  ).toHaveLength(1);

  // A full document load must also wait for router initialization before removing the flag.
  await page.goto("/apps/new?trial=started");
  await expect(page).toHaveURL(/\/apps\/new$/);
  await expect(
    page.getByText("We've started your 14-day Orvo Pro trial.", {
      exact: true,
    }),
  ).toBeVisible();
  expect(pageErrors).toEqual([]);

  await page.goto("/organizations/new");
  await expect(page.locator("#organization-name")).toBeVisible();
});
