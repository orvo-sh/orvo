import { describe, expect, test } from "vitest";

import { buildLog, insertLogs } from "../../helpers";
import { baseRange, useLogsServiceHarness } from "./support";

describe("LogsService log volume queries", () => {
  const harness = useLogsServiceHarness();

  test("returns zero-filled buckets and severity totals", async () => {
    await insertLogs(harness.clickhouse, [
      buildLog({
        app_id: "app_a",
        id: "log_error",
        timestamp: "2099-06-28T09:10:00.000Z",
        severity_text: "error",
      }),
      buildLog({
        app_id: "app_a",
        id: "log_warn",
        timestamp: "2099-06-28T09:20:00.000Z",
        severity_text: "warning",
      }),
      buildLog({
        app_id: "app_a",
        id: "log_debug",
        timestamp: "2099-06-28T10:20:00.000Z",
        severity_text: "debug",
      }),
      buildLog({
        app_id: "app_a",
        id: "log_info",
        timestamp: "2099-06-28T10:40:00.000Z",
        severity_text: "info",
      }),
    ]);

    const result = await harness.logsService.getLogVolume(
      {
        time: baseRange,
        bucketCount: 10,
      },
      { appId: "app_a" },
    );

    expect(result).toMatchObject({ success: true });
    if (!result.success) {
      return;
    }

    expect(result.data.buckets).toHaveLength(10);
    expect(result.data.buckets[0]).toMatchObject({
      error: 1,
      total: 1,
    });
    expect(result.data.buckets[1]).toMatchObject({
      warn: 1,
      total: 1,
    });
    expect(result.data.buckets[6]).toMatchObject({
      debug: 1,
      total: 1,
    });
    expect(result.data.buckets[8]).toMatchObject({
      info: 1,
      total: 1,
    });
  });

  test("applies filters to log volume queries", async () => {
    await insertLogs(harness.clickhouse, [
      buildLog({
        app_id: "app_a",
        service_name: "api",
        timestamp: "2099-06-28T09:10:00.000Z",
      }),
      buildLog({
        app_id: "app_a",
        service_name: "worker",
        timestamp: "2099-06-28T09:20:00.000Z",
      }),
    ]);

    const result = await harness.logsService.getLogVolume(
      {
        time: baseRange,
        bucketCount: 10,
        activeFilters: [
          {
            attribute: "service",
            operator: "eq",
            value: "api",
          },
        ],
      },
      { appId: "app_a" },
    );

    expect(result).toMatchObject({ success: true });
    if (!result.success) {
      return;
    }

    expect(
      result.data.buckets.reduce((sum, bucket) => sum + bucket.total, 0),
    ).toBe(1);
  });
});
