import { expect, test } from "@playwright/test";

const password = "VeryS3cure!";

test("a fresh install with no configuration takes an owner from sign-up to telemetry", async ({
  browser,
  page,
  request,
}) => {
  test.setTimeout(180_000);

  await page.goto("/sign-up", { waitUntil: "networkidle" });
  await expect(page.locator("#sign-up-github-button")).toHaveCount(0);
  await expect(page.getByText("Terms of Service")).toHaveCount(0);
  await page.locator("#sign-up-name").fill("Ada Owner");
  await page.locator("#sign-up-email").fill("owner@example.com");
  await page.locator("#sign-up-password").fill(password);
  await page.locator("#sign-up-submit-button").click();

  // No email is configured, so there is no verification step.
  await expect(page).toHaveURL(/\/apps\/new/);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#upload-app-logo-button")).toHaveCount(0);
  await page.locator("#app-name").fill("Checkout");
  await page.locator("#create-app-submit-button").click();
  await expect(page.getByTestId("app-home")).toBeVisible();
  const appUrl = new URL(page.url()).pathname.split("/").slice(0, 3).join("/");

  // Setup points at this install, never at Orvo Cloud.
  const endpoint = page.locator("input[readonly]").first();
  await expect(endpoint).not.toHaveValue(/orvo\.sh/);
  const ingestUrl = await endpoint.inputValue();
  // Keys are masked, so copying has to work, including over plain HTTP on a local network.
  await page.getByRole("button", { name: "Copy ingestion key" }).click();
  await expect(page.getByText("Copied ingestion key")).toBeVisible();
  await page.evaluate(() => {
    const field = document.createElement("textarea");
    field.id = "pasted";
    document.body.append(field);
    field.focus();
  });
  await page.keyboard.press("ControlOrMeta+V");
  const key = await page.locator("#pasted").inputValue();
  expect(key).toMatch(/^ing_/);

  for (const hidden of ["Monthly usage", "Recent conversations"])
    await expect(page.getByText(hidden)).toHaveCount(0);
  await expect(page.getByTestId("chat-composer")).toHaveCount(0);

  await page.goto(`${appUrl}/settings/features`);
  await expect(page.getByText("Off", { exact: true })).toHaveCount(5);
  await expect(page.getByRole("link", { name: "Billing & usage" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("link", { name: "Scout for Slack" })).toHaveCount(
    0,
  );

  const message = `self-hosted log ${Date.now()}`;
  const sent = await request.post(`${ingestUrl}/v1/logs`, {
    headers: { authorization: `Bearer ${key}` },
    data: {
      resourceLogs: [
        {
          resource: {
            attributes: [
              { key: "service.name", value: { stringValue: "checkout" } },
            ],
          },
          scopeLogs: [
            {
              logRecords: [
                {
                  timeUnixNano: `${Date.now()}000000`,
                  severityNumber: 9,
                  severityText: "INFO",
                  body: { stringValue: message },
                },
              ],
            },
          ],
        },
      ],
    },
  });
  expect(sent.status(), await sent.text()).toBe(200);
  await expect(async () => {
    await page.goto(`${appUrl}/logs`);
    await expect(
      page.getByTestId("logs-table-row").filter({ hasText: message }),
    ).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });

  // Everyone after the owner needs an invitation, shared as a link.
  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/sign-up");
  await expect(
    guest.getByRole("heading", { name: "You need an invitation" }),
  ).toBeVisible();
  const refused = await guest.request.post("/api/auth/sign-up/email", {
    headers: { origin: new URL(page.url()).origin },
    data: { name: "Eve", email: "eve@example.com", password },
  });
  expect(refused.status()).toBe(403);

  await page.goto(`${appUrl}/settings/organization/members?invite=1`, {
    waitUntil: "networkidle",
  });
  await page.locator("#invite-email").fill("teammate@example.com");
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = await page
    .getByRole("textbox", { name: "Invite link" })
    .inputValue();
  await guest.goto(link, { waitUntil: "networkidle" });
  await guest.locator("#sign-up-name").fill("Grace Teammate");
  await guest.locator("#sign-up-password").fill(password);
  await guest.locator("#sign-up-submit-button").click();
  await guest.getByRole("button", { name: "Accept invitation" }).click();
  await expect(guest.getByTestId("app-home")).toBeVisible();

  // A second organization does not depend on a billing trial.
  await page.goto("/organizations/new", { waitUntil: "networkidle" });
  await page.locator("#organization-name").fill("Second team");
  await page.locator("#create-organization-submit-button").click();
  await expect(page).toHaveURL(/\/apps\/new$/);
});
