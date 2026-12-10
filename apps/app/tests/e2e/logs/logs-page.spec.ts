import { expect, test } from "@playwright/test";
import { getClickHouseClient } from "@repo/clickhouse";

import { buildSpan, insertSpans } from "../../helpers/traces-fixtures";
import {
  buildLog,
  createLogsTestApp,
  openLogsPage,
  seedLogsForApp,
} from "./helpers";

test.use({ storageState: "tests/.auth/full-user.json" });

test("an error log opens the correlated trace and waterfall spans", async ({
  page,
}) => {
  const app = await createLogsTestApp();
  const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
  const rootSpanId = "00f067aa0ba902b7";
  const childSpanId = "f067aa0ba902b799";
  const startTime = new Date(Date.now() - 60_000);

  await seedLogsForApp(app.id, [
    buildLog({
      body: "Payment confirmation failed",
      timestamp: startTime.toISOString(),
      service_name: "checkout",
      severity_text: "ERROR",
      severity_number: 17,
      trace_id: traceId,
      span_id: childSpanId,
    }),
  ]);
  const clickhouse = getClickHouseClient({ url: process.env.CLICKHOUSE_URL! });
  try {
    await insertSpans(clickhouse, [
      buildSpan({
        appId: app.id,
        traceId,
        spanId: rootSpanId,
        name: "POST /checkout",
        startTime,
      }),
      buildSpan({
        appId: app.id,
        traceId,
        spanId: childSpanId,
        parentSpanId: rootSpanId,
        name: "Confirm payment",
        startTime,
      }),
    ]);
  } finally {
    await clickhouse.close();
  }

  await openLogsPage(page, app.id);
  await page
    .getByTestId("logs-table-row")
    .filter({ hasText: "Payment confirmation failed" })
    .click();
  const tracePrefix = "/a/" + app.id + "/traces/";
  const traceLink = page
    .getByTestId("log-detail-panel")
    .locator('a[href^="' + tracePrefix + '"]');
  await expect(traceLink).toHaveCount(1);
  const destination = await traceLink.getAttribute("href");
  expect(destination).toMatch(new RegExp("^" + tracePrefix + "[^/]+$"));
  await traceLink.click();
  await expect(page).toHaveURL((url) => url.pathname === destination);

  await expect(
    page.getByText("POST /checkout", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("Confirm payment", { exact: true }).first(),
  ).toBeVisible();
});

test("selected log deep links load detail data even when the row is not in the first page", async ({
  page,
}) => {
  const app = await createLogsTestApp();
  const targetId = "log_target";
  const now = Date.now();

  await seedLogsForApp(
    app.id,
    Array.from({ length: 255 }, (_, index) =>
      buildLog({
        id: index === 254 ? targetId : `log_${String(index).padStart(3, "0")}`,
        timestamp: new Date(now - index * 1_000).toISOString(),
        body:
          index === 254
            ? "Deep linked log body"
            : `Paged log ${String(index).padStart(3, "0")}`,
      }),
    ),
  );

  await openLogsPage(page, app.id, `?log=${targetId}`);

  await expect(page.getByTestId("log-detail-panel")).toBeVisible();
  await expect(page.getByText("Deep linked log body")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`log=${targetId}`));
});
