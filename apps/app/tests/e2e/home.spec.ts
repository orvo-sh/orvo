import { expect, test } from "@playwright/test";
import { getDb } from "@repo/db";
import { getClickHouseClient } from "@repo/clickhouse";
import { app, chat, chatMessage, deployment, incident } from "@repo/db/schema";
import { genId } from "@repo/utils";
import { eq } from "drizzle-orm";
import { createLogsTestApp } from "./logs/helpers";
import { buildSpan, insertSpans } from "../helpers/traces-fixtures";

test.use({ storageState: "tests/.auth/full-user.json" });

test("Home uses app-scoped records and keeps incident, deployment and conversation links working", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const db = getDb(process.env.POSTGRES_URL!);
  const current = await createLogsTestApp();
  const other = await createLogsTestApp();
  const now = Date.now();
  await db
    .update(app)
    .set({ tracesFirstReceivedAt: new Date(now) })
    .where(eq(app.id, current.id));
  const incidentIds = Array.from({ length: 4 }, () => genId("inc"));
  await db.insert(incident).values(
    incidentIds.map((id, index) => ({
      id,
      appId: current.id,
      sourceType: "heartbeat" as const,
      sourceId: genId("hbm"),
      sourceKey: id,
      type: "heartbeat_missed" as const,
      title: `Home incident ${index + 1}`,
      severity: "critical" as const,
      openedAt: new Date(now - (index + 1) * 60_000),
    })),
  );
  const deploymentId = genId("deploy");
  await db.insert(deployment).values({
    id: deploymentId,
    appId: current.id,
    idempotencyKey: deploymentId,
    service: "checkout",
    environment: "production",
    version: "home-v2",
    deployedAt: new Date(now - 5 * 60_000),
  });
  const chatId = genId("chat");
  await db.insert(chat).values([
    {
      id: chatId,
      appId: current.id,
      organizationId: current.organizationId,
      createdBy: current.createdBy!,
      title: "Investigate checkout",
    },
    {
      id: genId("chat"),
      appId: other.id,
      organizationId: other.organizationId,
      createdBy: other.createdBy!,
      title: "Other app private conversation",
    },
  ]);
  await db.insert(chatMessage).values({
    chatId,
    id: genId("msg"),
    position: 0,
    role: "user",
    parts: [{ type: "text", text: "Find the slow checkout span" }],
  });
  const clickhouse = getClickHouseClient({ url: process.env.CLICKHOUSE_URL! });
  try {
    await insertSpans(clickhouse, [
      buildSpan({
        appId: current.id,
        traceId: "a".repeat(32),
        spanId: "b".repeat(16),
        name: "POST /checkout",
        startTime: new Date(now - 10 * 60_000),
      }),
    ]);
  } finally {
    await clickhouse.close();
  }

  // The first visit also waits for the dev server to compile Home.
  await page.goto(`/a/${current.id}/home`, { timeout: 60_000 });
  // Menus and the composer need the hydrated client.
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("heading", { name: "Home", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Scout", exact: true }),
  ).toHaveCount(0);
  const incidents = page.getByRole("region", {
    name: "Open incidents",
    exact: true,
  });
  await expect(
    incidents.getByRole("link", { name: /Home incident/ }),
  ).toHaveCount(3);
  await incidents.getByRole("button", { name: "Incident actions" }).click();
  await page.getByRole("menuitem", { name: "View all incidents" }).click();
  await expect(page).toHaveURL(new RegExp(`/a/${current.id}/incidents$`));
  await page.goBack();
  await page.waitForLoadState("networkidle");
  const health = page.getByRole("region", {
    name: "Health",
    exact: true,
  });
  await expect(health.getByText("Error rate", { exact: true })).toBeVisible();
  await expect(health.getByText("p95 latency", { exact: true })).toBeVisible();
  expect(await health.innerHTML()).not.toMatch(/NaN|Infinity/);
  await expect(
    health.getByRole("link", { name: "Inspect deployment home-v2" }).first(),
  ).toHaveAttribute("href", `/a/${current.id}/deployments/${deploymentId}`);
  await expect(
    page.getByRole("button", {
      name: /Did checkout home-v2 cause the home incident 1/,
    }),
  ).toBeVisible();
  await expect(page.getByText("Other app private conversation")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("home-desktop.png") });
  await page.getByRole("link", { name: /Investigate checkout/ }).click();
  await expect(page).toHaveURL(new RegExp(`/chat/${chatId}$`));
  await expect(
    page.getByText("Find the slow checkout span", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Chat", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/a/${current.id}/home$`));
  await incidents.getByRole("link", { name: /Home incident 1/ }).click();
  await expect(page).toHaveURL(new RegExp(`/incidents/${incidentIds[0]}$`));

  await page.goto(`/a/${current.id}/overview?preset=last_24_hours`);
  await expect(page).toHaveURL(
    new RegExp(`/a/${current.id}/home\\?preset=last_24_hours$`),
  );
  await page.goto(`/a/${current.id}/chat`);
  await expect(page).toHaveURL(new RegExp(`/a/${current.id}/home$`));
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("textbox", { name: "Message Scout" }),
  ).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("home-mobile.png") });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("Home creates a real conversation, uploads attachments and submits to Scout with visible failure feedback", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const current = await createLogsTestApp();
  await page.goto(`/a/${current.id}/home`, { timeout: 30_000 });
  // Menus and the composer need the hydrated client.
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByText("Start sending telemetry", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Recent conversations" })
      .getByText("No conversations yet", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Message Scout" })
    .fill("Investigate my checkout errors");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files", exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: "error.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Checkout returned 502"),
  });
  await expect(
    page.getByRole("button", { name: "Remove error.txt" }),
  ).toBeVisible();
  const submitted = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/api/chat" &&
      request.method() === "POST",
  );
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  const request = await submitted;
  expect(request.postDataJSON().appId).toBe(current.id);
  expect(request.postDataJSON().message.parts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        type: "text",
        text: "Investigate my checkout errors",
      }),
      expect.objectContaining({
        type: "file",
        filename: "error.txt",
        mediaType: "text/plain",
      }),
    ]),
  );
  await expect(page).toHaveURL(new RegExp(`/a/${current.id}/chat/`));
  // The isolated E2E server disables the model provider; the real endpoint must
  // report that failure without losing the conversation or making a paid call.
  await expect(
    page.getByText("Chat is not configured.", { exact: true }),
  ).toBeVisible();
  const saved = await getDb(process.env.POSTGRES_URL!).query.chat.findFirst({
    where: eq(chat.id, request.postDataJSON().id),
  });
  expect(saved?.appId).toBe(current.id);
  await page.goto(`/a/${current.id}/home`, { timeout: 30_000 });
  await expect(
    page
      .getByRole("region", { name: "Recent conversations" })
      .getByRole("link", { name: /New chat/ }),
  ).toBeVisible();
});
