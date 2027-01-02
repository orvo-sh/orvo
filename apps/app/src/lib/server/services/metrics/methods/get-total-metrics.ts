import { recordError } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { z } from "zod";
import { resolveTimeFilter } from "../../shared/time-filter";
import { quote, toDateTime64 } from "../../shared/query-builders";
import { getTotalMetricsInputSchema } from "../schema";

const createGetTotalMetrics =
  ({ clickhouse, logger }: { clickhouse: ClickHouse; logger: Logger }) =>
  async (
    input: z.input<typeof getTotalMetricsInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getTotalMetricsInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const { startAtUtc, endAtUtc } = resolveTimeFilter(validated.data.time);
      const result = await clickhouse.query({
        format: "JSONEachRow",
        query: `
        SELECT count() AS total
        FROM metrics_raw
        WHERE app_id = ${quote(context.appId)}
          AND time >= ${toDateTime64(startAtUtc)}
          AND time <= ${toDateTime64(endAtUtc)}
      `,
      });
      const rows = (await result.json()) as unknown as Array<{
        total: number | string;
      }>;
      return ok({ total: Number(rows[0]?.total ?? 0) });
    } catch (error) {
      recordError(error);
      logger.error(
        "getTotalMetrics: failed to fetch total metrics",
        error as Error,
      );
      return err("Failed to fetch total metrics.");
    }
  };

export { createGetTotalMetrics };
