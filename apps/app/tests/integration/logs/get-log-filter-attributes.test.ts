import { describe, expect, test } from "vitest";

import { buildLog, insertLogs } from "../../helpers";
import { useLogsServiceHarness } from "./support";

describe("LogsService.getLogFilterAttributes", () => {
  const harness = useLogsServiceHarness();

  test("scopes discovered dynamic attributes by app", async () => {
    await insertLogs(harness.clickhouse, [
      buildLog({
        app_id: "app_a",
        resource_attributes: {
          "host.name": "web-01",
        },
      }),
      buildLog({
        app_id: "app_a",
        timestamp: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
        resource_attributes: {
          "retired.key": "old",
        },
      }),
      buildLog({
        app_id: "app_b",
        resource_attributes: {
          "cluster.name": "private-cluster",
        },
      }),
    ]);

    const result = await harness.logsService.getLogFilterAttributes({
      appId: "app_a",
    });

    expect(result).toMatchObject({ success: true });
    if (!result.success) {
      return;
    }

    expect(result.data.attributes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "resource.host.name" }),
      ]),
    );
    expect(result.data.attributes).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "resource.cluster.name" }),
      ]),
    );
    expect(result.data.attributes).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "resource.retired.key" }),
      ]),
    );
  });
});
