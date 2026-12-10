import { expect, test } from "@playwright/test";
import { getDb } from "@repo/db";
import { app } from "@repo/db/schema";
import { genId } from "@repo/utils";

test.use({ storageState: "tests/.auth/full-user.json" });

test("opening Create with Scout prepares a draft without sending a model request", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const db = getDb(process.env.POSTGRES_URL!);
  const owner = await db.query.user.findFirst({
    where: ({ email }, { eq }) =>
      eq(email, "setup-full-user@test-accounts.orvo.sh"),
  });
  if (!owner) throw new Error("Verified browser fixture not found");
  const membership = await db.query.member.findFirst({
    where: ({ userId }, { eq }) => eq(userId, owner.id),
  });
  if (!membership) throw new Error("Browser fixture has no organization");
  const appId = genId("app");
  await db.insert(app).values({
    id: appId,
    organizationId: membership.organizationId,
    name: "Scout draft consent " + appId,
    createdBy: owner.id,
  });

  const requests: string[] = [];
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname === "/api/chat" &&
      request.method() === "POST"
    )
      requests.push(request.url());
  });

  await page.goto("/a/" + appId + "/dashboards");
  // This menu depends on the hydrated client; wait for the page to settle as
  // the original release journey did.
  await page.waitForLoadState("networkidle");
  await page
    .getByRole("button", {
      name: "More dashboard creation options",
      exact: true,
    })
    .click();
  await page
    .getByRole("menuitem", { name: "Create with Scout", exact: true })
    .click();
  const composer = page.getByRole("textbox", { name: "Message Scout" });
  await expect(composer).toBeVisible();
  await expect(composer).not.toHaveValue("");
  expect(requests).toEqual([]);
});
