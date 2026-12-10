import type { getClickHouseClient } from "@repo/clickhouse";

// Called only by deleteApp after authorization and while holding its app lock.
// Each deletion is safe to repeat after a partially completed attempt.
const createDeleteAppData =
  ({ clickhouse }: { clickhouse: ReturnType<typeof getClickHouseClient> }) =>
  async (appId: string) => {
    for (const table of [
      "logs_raw",
      "traces_raw",
      "metrics_raw",
      "heartbeat_checkins",
      "trace_metrics_1m",
      "host_metrics_latest",
    ] as const) {
      await clickhouse.command({
        query: `ALTER TABLE ${table} DELETE WHERE app_id = {app_id:String}`,
        query_params: { app_id: appId },
        clickhouse_settings: { mutations_sync: "1" },
      });
      const remaining = await clickhouse.query({
        query: `SELECT app_id FROM ${table} WHERE app_id = {app_id:String} LIMIT 1`,
        query_params: { app_id: appId },
        format: "JSONEachRow",
      });
      if ((await remaining.json()).length)
        throw new Error("App data deletion verification failed.");
    }
  };

export { createDeleteAppData };
