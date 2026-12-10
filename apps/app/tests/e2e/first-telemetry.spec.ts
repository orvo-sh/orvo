import { expect, test } from "@playwright/test";
import { getClickHouseClient } from "@repo/clickhouse";
import { getDb } from "@repo/db";
import { ingestionKey } from "@repo/db/schema";
import { genId } from "@repo/utils";

import { startIngestServer } from "../helpers/ingest-server";
import { createLogsTestApp, openLogsPage } from "./logs/helpers";

test.use({ storageState: "tests/.auth/full-user.json" });

test("a new app receives its first log through real Go ingest", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const ingest = await startIngestServer();
  const databaseUrl = process.env.POSTGRES_URL!;
  try {
    const { id: appId } = await createLogsTestApp();
    const key = "ing_test_" + crypto.randomUUID().replaceAll("-", "");
    await getDb(databaseUrl)
      .insert(ingestionKey)
      .values({
        id: genId("ingk"),
        appId,
        name: "First telemetry fixture",
        key,
      });

    const message = "Checkout accepted its first order";
    const response = await fetch(`${ingest.origin}/v1/logs`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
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
                    timeUnixNano: (BigInt(Date.now()) * 1_000_000n).toString(),
                    severityNumber: 9,
                    severityText: "INFO",
                    body: { stringValue: message },
                  },
                ],
              },
            ],
          },
        ],
      }),
    });
    expect(response.status, await response.text()).toBe(202);

    const clickhouse = getClickHouseClient({
      url: process.env.CLICKHOUSE_URL!,
    });
    try {
      await expect
        .poll(
          async () => {
            const result = await clickhouse.query({
              query:
                "SELECT count() AS count FROM logs_raw WHERE app_id = {appId:String} AND body = {body:String}",
              query_params: { appId, body: message },
              format: "JSONEachRow",
            });
            const [row] = await result.json<{ count: string }>();
            return Number(row.count);
          },
          { message: "Go ingest writes the accepted payload to the new app" },
        )
        .toBe(1);
    } finally {
      await clickhouse.close();
    }

    await openLogsPage(page, appId);
    await expect(
      page.getByTestId("logs-table-row").filter({ hasText: message }),
    ).toBeVisible();
  } finally {
    await ingest.stop();
  }
});
