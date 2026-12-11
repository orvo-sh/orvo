import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

for (const [slug, name, count] of [
  ["api-monitoring", "API monitoring", 7],
  ["ai-llm-monitoring", "AI & LLM monitoring", 6],
  ["infrastructure-monitoring", "Infrastructure monitoring", 10],
  ["error-monitoring", "Error monitoring", 7],
] as const) {
  test(`capture ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?dashboard=${slug}`);
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("dashboard-panel")).toHaveCount(count);
    await expect(
      page.locator('[data-testid="dashboard-panel"] [aria-busy="true"]'),
    ).toHaveCount(0);
    await expect(
      page.getByText("No data in this time range", { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Could not load panel data", { exact: true }),
    ).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    // Let ResizeObserver and chart transitions settle before rasterizing.
    await page.waitForTimeout(1200);
    await expect(page.getByTestId("app-navigation")).toBeVisible();
    await expect(page.getByText("Sopeasy, LLC", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Cartlane", exact: true }),
    ).toBeVisible();
    expect(
      await page
        .getByRole("img", { name: "Cartlane", exact: true })
        .evaluate((el) => (el as HTMLImageElement).naturalWidth),
    ).toBeGreaterThan(0);
    if (slug === "infrastructure-monitoring") {
      for (const [index, color] of [
        [0, "var(--color-primary)"],
        [1, "var(--color-amber-500)"],
        [2, "var(--color-destructive)"],
      ] as const) {
        await expect(
          page
            .getByTestId("dashboard-gauges")
            .nth(index)
            .locator("path[pathLength]"),
        ).toHaveAttribute("stroke", color);
      }
    }
    expect(errors).toEqual([]);
    expect(
      await page
        .getByTestId("panel-stat-values")
        .first()
        .locator("span.block")
        .evaluate((el) => getComputedStyle(el).fontSize),
    ).toBe("18px");
    expect(
      await page
        .getByTestId("dashboard-panel")
        .evaluateAll((panels) =>
          panels.every(
            (panel) =>
              panel.getBoundingClientRect().bottom <= window.innerHeight,
          ),
        ),
    ).toBe(true);
    await page.mouse.move(0, 0);
    await page.screenshot({
      path: fileURLToPath(
        new URL(
          `../../site/src/lib/assets/dashboard-${slug}-screenshot.png`,
          import.meta.url,
        ),
      ),
      animations: "disabled",
    });
  });
}

test("capture Cartlane trace investigation for the landing page", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 820 });
  await page.goto("/?scene=trace");
  await expect(
    page.getByRole("heading", { name: "POST /v1/checkout", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("app-navigation")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Cartlane", exact: true }),
  ).toBeVisible();
  for (const name of [
    "API monitoring",
    "AI & LLM monitoring",
    "Infrastructure monitoring",
  ]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await expect(
    page.getByRole("link", { name: "Error monitoring", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Decie Femayi", { exact: true })).toBeVisible();
  await expect(
    page.getByText("connection acquisition timeout:", { exact: false }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  // Match the reference's mid-trace and mid-response composition. The real
  // waterfall keeps its labels and ruler sticky as both scroll axes move.
  const waterfall = page
    .getByTestId("hero-waterfall")
    .locator(".overflow-auto");
  await waterfall.evaluate((el) => {
    el.scrollTop = 126;
    el.scrollLeft = el.scrollWidth - el.clientWidth;
  });
  await page.getByTestId("hero-scout-messages").evaluate((el) => {
    el.scrollTop = 156;
  });
  await page.waitForTimeout(300);
  expect(await waterfall.evaluate((el) => el.scrollTop)).toBe(126);
  expect(
    await page
      .getByTestId("hero-scout-messages")
      .evaluate((el) => el.scrollTop),
  ).toBe(156);
  expect(
    await page
      .getByRole("img", { name: "Cartlane", exact: true })
      .evaluate((el) => (el as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: fileURLToPath(
      new URL(
        "../../site/src/lib/assets/dashboard-trace-screenshot.png",
        import.meta.url,
      ),
    ),
    animations: "disabled",
  });
});

test("capture Scout chat investigation for the landing page", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 820 });
  await page.goto("/?scene=scout-chat");
  await expect(
    page.getByRole("heading", {
      name: "Investigating checkout failures",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByTestId("app-navigation")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Cartlane", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Decie Femayi", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Payments is running out of database connections", {
      exact: true,
    }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  expect(errors).toEqual([]);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: fileURLToPath(
      new URL(
        "../../site/src/lib/assets/scout-chat-screenshot.png",
        import.meta.url,
      ),
    ),
    animations: "disabled",
  });
});

test("capture Deployments list and detail screenshots for product docs", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/?scene=deployments-docs");
  await expect(
    page.getByRole("heading", { name: "Deployments", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("v2.14.3", { exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
  expect(errors).toEqual([]);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: fileURLToPath(
      new URL(
        "../../site/static/docs/screenshots/product/deployments.png",
        import.meta.url,
      ),
    ),
    animations: "disabled",
  });

  await page.goto("/?scene=deployment-detail-docs");
  await expect(
    page.getByRole("heading", { name: "v2.14.3", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Performance comparison", exact: true }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  expect(errors).toEqual([]);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: fileURLToPath(
      new URL(
        "../../site/static/docs/screenshots/product/deployment-detail.png",
        import.meta.url,
      ),
    ),
    animations: "disabled",
  });
});

test("capture Service map screenshots for product docs", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/?scene=service-map-docs");
  await expect(
    page.getByRole("heading", { name: "Service map", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("service-map-canvas")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await expect(
    page.locator('[data-service-node="payments-service"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-service-node="external:external:api.stripe.com"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-service-node="external:messaging:kafka"]'),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  expect(errors).toEqual([]);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: fileURLToPath(
      new URL(
        "../../site/static/docs/screenshots/product/service-map.png",
        import.meta.url,
      ),
    ),
    animations: "disabled",
  });

  await page.locator('[data-service-node="payments-service"]').click();
  const inspector = page.getByTestId("service-inspector");
  await expect(inspector).toBeVisible();
  await expect(
    inspector.getByRole("link", { name: "View traces", exact: true }),
  ).toBeVisible();
  await expect(
    inspector.getByRole("heading", { name: /^Upstream\s*1$/ }),
  ).toBeVisible();
  await expect(
    inspector.getByRole("heading", { name: /^Downstream\s*3$/ }),
  ).toBeVisible();
  await page.waitForTimeout(600);
  expect(errors).toEqual([]);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: fileURLToPath(
      new URL(
        "../../site/static/docs/screenshots/product/service-map-inspector.png",
        import.meta.url,
      ),
    ),
    animations: "disabled",
  });
});
