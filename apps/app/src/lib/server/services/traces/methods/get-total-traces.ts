import { recordError } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { z } from "zod";
import { resolveTimeFilter } from "../../shared/time-filter";
import { getTotalTracesInputSchema } from "../schema";
import { quote, toDateTime64 } from "../shared";

const createGetTotalTraces =
  ({ clickhouse, logger }: { clickhouse: ClickHouse; logger: Logger }) =>
  async (
    input: z.input<typeof getTotalTracesInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getTotalTracesInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const { startAtUtc, endAtUtc } = resolveTimeFilter(validated.data.time);
      const result = await clickhouse.query({
        format: "JSONEachRow",
        query: `
        SELECT uniqExact(trace_id) AS total
        FROM traces_raw
        WHERE app_id = ${quote(context.appId)}
          AND start_time >= ${toDateTime64(startAtUtc)}
          AND start_time <= ${toDateTime64(endAtUtc)}
      `,
      });
      const rows = (await result.json()) as unknown as Array<{
        total: number | string;
      }>;
      return ok({ total: Number(rows[0]?.total ?? 0) });
    } catch (error) {
      recordError(error);
      logger.error(
        "getTotalTraces: failed to fetch total traces",
        error as Error,
      );
      return err("Failed to fetch total traces.");
    }
  };

export { createGetTotalTraces };
