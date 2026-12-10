import { expect, test, type Page } from "@playwright/test";
import { getDb } from "@repo/db";
import { member, user } from "@repo/db/schema";
import { genId } from "@repo/utils";
import { eq } from "drizzle-orm";
import { createApp, createOrganization } from "../helpers/app-fixtures";

const createDeletionFixture = async (page: Page) => {
  const db = getDb(process.env.POSTGRES_URL!);
  const owner = await db.query.user.findFirst({
    where: eq(user.email, "setup-full-user@test-accounts.orvo.sh"),
  });
  expect(owner).toBeDefined();
  // These tests change and delete the active organization. Give each test
  // its own server-side session so the saved release-suite session is untouched.
  const signIn = await page.request.post("/api/auth/sign-in/email", {
    data: { email: owner!.email, password: "VeryS3cure!" },
  });
  expect(signIn.ok()).toBe(true);
  const org = await createOrganization(db, {
    name: "Organization to delete " + genId("case"),
  });
  await db.insert(member).values({
    id: genId("memb"),
    userId: owner!.id,
    organizationId: org.id,
    role: "owner",
    appAccessMode: "all",
    createdAt: new Date(),
  });
  const app = await createApp(db, {
    organizationId: org.id,
    name: "App to delete",
  });
  expect(
    (
      await page.request.post("/api/auth/organization/set-active", {
        data: { organizationId: org.id },
      })
    ).ok(),
  ).toBe(true);
  return { db, org, app };
};

test("an owner cancels, confirms, and deletes an organization from General settings", async ({
  page,
}) => {
  const { db, org, app } = await createDeletionFixture(page);
  const bypass = await page.request.post("/api/auth/organization/delete", {
    data: { organizationId: org.id },
  });
  expect(bypass.ok()).toBe(false);

  await page.goto(`/a/${app.id}/settings/organization/general`);
  await page.getByTestId("delete-organization").click();
  const dialog = page.getByRole("alertdialog", {
    name: "Delete organization?",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByTestId("confirm-delete-organization"),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(
    await db.query.organization.findFirst({
      where: ({ id }, { eq }) => eq(id, org.id),
    }),
  ).toBeDefined();
  await page.getByTestId("delete-organization").click();
  await dialog.getByTestId("delete-organization-name").fill("wrong name");
  await expect(
    dialog.getByTestId("confirm-delete-organization"),
  ).toBeDisabled();
  await dialog.getByTestId("delete-organization-name").fill(org.name);
  await dialog.getByTestId("confirm-delete-organization").click();
  await expect(page).toHaveURL(/\/organizations$/);
  expect(
    await db.query.organization.findFirst({
      where: ({ id }, { eq }) => eq(id, org.id),
    }),
  ).toBeUndefined();
  expect(
    await db.query.app.findFirst({ where: ({ id }, { eq }) => eq(id, app.id) }),
  ).toBeUndefined();
});

test("an owner deletes an app, then the last app, from app General settings", async ({
  page,
}) => {
  const { db, org, app } = await createDeletionFixture(page);
  const sibling = await createApp(db, {
    organizationId: org.id,
    name: "Sibling app",
  });
  await page.goto(`/a/${app.id}/settings`);
  await page.getByTestId("delete-app").click();
  const dialog = page.getByRole("alertdialog", { name: "Delete app?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("confirm-delete-app")).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(
    await db.query.app.findFirst({ where: ({ id }, { eq }) => eq(id, app.id) }),
  ).toBeDefined();
  await page.getByTestId("delete-app").click();
  await dialog.getByTestId("delete-app-name").fill("wrong name");
  await expect(dialog.getByTestId("confirm-delete-app")).toBeDisabled();
  await dialog.getByTestId("delete-app-name").fill(app.name);
  await dialog.getByTestId("confirm-delete-app").click();
  await expect(page).toHaveURL(new RegExp(`/a/${sibling.id}/overview$`));
  expect(
    await db.query.app.findFirst({ where: ({ id }, { eq }) => eq(id, app.id) }),
  ).toBeUndefined();
  expect(
    await db.query.organization.findFirst({
      where: ({ id }, { eq }) => eq(id, org.id),
    }),
  ).toBeDefined();
  await page.goto(`/a/${sibling.id}/settings`);
  await page.getByTestId("delete-app").click();
  await dialog.getByTestId("delete-app-name").fill(sibling.name);
  await dialog.getByTestId("confirm-delete-app").click();
  await expect(page).toHaveURL(/\/apps\/new$/);
  expect(
    await db.query.app.findFirst({
      where: ({ id }, { eq }) => eq(id, sibling.id),
    }),
  ).toBeUndefined();
});
