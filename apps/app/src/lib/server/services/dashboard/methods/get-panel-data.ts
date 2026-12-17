import { resolvePanelUnit } from "$lib/dashboards/units";
import { isAdditivePanel } from "$lib/dashboards/presentation";
import { recordError } from "$lib/instrumentation";
import type { ClickHouse } from "@repo/clickhouse";
import type { DB } from "@repo/db";
import { createGetOperationalPanelData } from "./get-operational-panel-data";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { z } from "zod";
import {
  createQueryBindings,
  normalizeDateTime,
} from "../../shared/query-builders";
import { resolveTimeFilter } from "../../shared/time-filter";
import { resolveAggregationExpression } from "../../metrics/shared";
import { dashboardPanelDataInputSchema } from "../schema";

const createGetPanelData =
  ({
    db,
    clickhouse,
    logger,
  }: {
    db: DB;
    clickhouse: ClickHouse;
    logger: Logger;
  }) =>
  async (
    input: z.input<typeof dashboardPanelDataInputSchema>,
    context: { appId: string },
  ) => {
    const validated = dashboardPanelDataInputSchema.safeParse(input);
    if (!validated.success) return err("Invalid panel query.");
    const { panel, timeRange } = validated.data;
    const empty = {
      series: [] as {
        name: string;
        value: number | null;
        previousValue: number | null;
        buckets: { time: string; value: number | null }[];
      }[],
      logs: [] as {
        time: string;
        service: string;
        severity: string;
        message: string;
      }[],
      unit: "",
      total: null as number | null,
      seriesCount: 0,
      queriedAt: new Date().toISOString(),
      startAt: "",
      endAt: "",
    };
    if (panel.visualization === "text") return ok(empty);
    try {
      let { startAtUtc, endAtUtc } = resolveTimeFilter(
        validated.data.time ?? {
          kind: "preset",
          preset: timeRange,
        },
      );
      if (validated.data.endAt && validated.data.time?.kind !== "range") {
        const duration = endAtUtc.getTime() - startAtUtc.getTime();
        endAtUtc = new Date(validated.data.endAt);
        startAtUtc = new Date(endAtUtc.getTime() - duration);
      }
      empty.startAt = startAtUtc.toISOString();
      empty.endAt = endAtUtc.toISOString();
      if (panel.source === "incidents" || panel.source === "heartbeats") {
        const result = await createGetOperationalPanelData({ db })(panel, {
          ...context,
          startAtUtc,
          endAtUtc,
        });
        return ok({
          ...empty,
          ...result,
          series: await (async () => {
            const previous =
              panel.visualization === "stat" && panel.source === "incidents"
                ? await createGetOperationalPanelData({ db })(panel, {
                    ...context,
                    startAtUtc: new Date(
                      startAtUtc.getTime() -
                        (endAtUtc.getTime() - startAtUtc.getTime()),
                    ),
                    endAtUtc: new Date(startAtUtc.getTime() - 1),
                  })
                : null;
            return result.series.map((series) => ({
              ...series,
              previousValue:
                panel.source === "heartbeats"
                  ? null
                  : (previous?.series.find((item) => item.name === series.name)
                      ?.value ?? 0),
            }));
          })(),
          total: result.series.reduce(
            (sum, series) => sum + (series.value ?? 0),
            0,
          ),
          seriesCount: result.series.length,
        });
      }
      const bindings = createQueryBindings();
      const table =
        panel.source === "traces"
          ? "traces_raw"
          : panel.source === "metrics"
            ? "metrics_raw"
            : "logs_raw";
      const timeColumn =
        panel.source === "traces"
          ? "start_time"
          : panel.source === "metrics"
            ? "time"
            : "timestamp";
      const where = [
        `app_id = ${bindings.bindString("app_id", context.appId)}`,
        `${timeColumn} >= ${bindings.bindDateTime64("start", startAtUtc)}`,
        `${timeColumn} <= ${bindings.bindDateTime64("end", endAtUtc)}`,
      ];
      if (panel.service)
        where.push(
          `service_name = ${bindings.bindString("service", panel.service)}`,
        );
      if (panel.environment)
        where.push(
          `deployment_environment = ${bindings.bindString("environment", panel.environment)}`,
        );
      if (panel.source === "metrics")
        where.push(
          `metric_name = ${bindings.bindString("metric", panel.metricName)}`,
        );
      if (panel.source === "metrics" && panel.metricState)
        where.push(
          `attributes['state'] = ${bindings.bindString("metric_state", panel.metricState)}`,
        );
      if (panel.source === "traces" && panel.traceScope === "server")
        where.push(
          "kind = 2",
          "(span_attributes['http.request.method'] != '' OR span_attributes['http.method'] != '' OR span_attributes['http.route'] != '')",
        );
      if (panel.source === "traces" && panel.traceScope === "ai")
        where.push(
          "(span_attributes['gen_ai.request.model'] != '' OR span_attributes['gen_ai.response.model'] != '' OR mapContains(span_attributes, 'gen_ai.usage.input_tokens') OR mapContains(span_attributes, 'gen_ai.usage.output_tokens'))",
        );
      const modelExpression =
        "if(span_attributes['gen_ai.response.model'] = '', span_attributes['gen_ai.request.model'], span_attributes['gen_ai.response.model'])";
      if (panel.source === "traces" && panel.model)
        where.push(
          `${modelExpression} = ${bindings.bindString("model", panel.model)}`,
        );
      if (panel.source === "traces" && panel.provider)
        where.push(
          `span_attributes['gen_ai.provider.name'] = ${bindings.bindString("provider", panel.provider)}`,
        );
      const tokenAttribute = (
        {
          input_tokens: "gen_ai.usage.input_tokens",
          output_tokens: "gen_ai.usage.output_tokens",
          total_tokens: "gen_ai.usage.total_tokens",
        } as Record<string, string>
      )[panel.measure];
      const inputTokens =
        "toFloat64OrNull(span_attributes['gen_ai.usage.input_tokens'])";
      const outputTokens =
        "toFloat64OrNull(span_attributes['gen_ai.usage.output_tokens'])";
      const tokenValue =
        panel.measure === "total_tokens"
          ? `coalesce(toFloat64OrNull(span_attributes['gen_ai.usage.total_tokens']), if(${inputTokens} >= 0 AND ${outputTokens} >= 0, ${inputTokens} + ${outputTokens}, NULL))`
          : tokenAttribute
            ? `toFloat64OrNull(span_attributes[${bindings.bindString("token_attribute", tokenAttribute)}])`
            : null;
      if (tokenValue) where.push(`${tokenValue} >= 0`);
      if (panel.measure === "input_output_ratio")
        where.push(`${inputTokens} >= 0`, `${outputTokens} >= 0`);
      if (panel.visualization === "logs") {
        const result = await clickhouse.query({
          format: "JSONEachRow",
          query: `SELECT timestamp, service_name, severity_text, body FROM logs_raw WHERE ${where.join(" AND ")} ORDER BY timestamp DESC LIMIT 50`,
          query_params: bindings.query_params,
        });
        const rows = await result.json<{
          timestamp: string;
          service_name: string;
          severity_text: string;
          body: string;
        }>();
        return ok({
          ...empty,
          logs: rows.map((row) => ({
            time: normalizeDateTime(row.timestamp),
            service: row.service_name,
            severity: row.severity_text,
            message: row.body,
          })),
        });
      }
      const bucketCount = 60;
      const bucketMs = Math.max(
        1,
        Math.ceil((endAtUtc.getTime() - startAtUtc.getTime()) / bucketCount),
      );
      const groupExpression =
        panel.source === "traces" && panel.groupBy === "endpoint"
          ? "if(span_attributes['http.route'] = '', 'Unknown endpoint', concat(if(span_attributes['http.request.method'] = '', span_attributes['http.method'], span_attributes['http.request.method']), ' ', span_attributes['http.route']))"
          : panel.source === "traces" && panel.groupBy === "http_status"
            ? "if(coalesce(nullIf(span_attributes['http.response.status_code'], ''), nullIf(span_attributes['http.status_code'], '')) IS NULL, 'Unknown status', coalesce(nullIf(span_attributes['http.response.status_code'], ''), span_attributes['http.status_code']))"
            : panel.source === "logs" && panel.groupBy === "severity"
              ? "multiIf(severity_number >= 21, 'Fatal', severity_number >= 17, 'Error', severity_number >= 13, 'Warn', severity_number >= 9, 'Info', severity_number >= 5, 'Debug', severity_number >= 1, 'Trace', 'Unspecified')"
              : panel.source === "traces" && panel.groupBy === "model"
                ? `if(${modelExpression} = '', 'Unknown model', ${modelExpression})`
                : panel.source === "traces" && panel.groupBy === "provider"
                  ? "if(span_attributes['gen_ai.provider.name'] = '', 'Unknown provider', span_attributes['gen_ai.provider.name'])"
                  : panel.groupBy === "host" && panel.source === "metrics"
                    ? "if(host_name = '', 'Unknown host', host_name)"
                    : panel.groupBy === "service"
                      ? "if(service_name = '', 'Unknown service', service_name)"
                      : "'All'";
      const numeric =
        panel.source === "traces"
          ? "duration_ns / 1000000"
          : "coalesce(value_double, toFloat64(value_int), histogram_sum)";
      const aggregate = panel.aggregation.startsWith("p")
        ? `quantile(${Number(panel.aggregation.slice(1)) / 100})(${numeric})`
        : `${panel.aggregation}(${numeric})`;
      const traceFailure =
        panel.traceScope === "server"
          ? "(status_code = 2 OR toUInt16OrZero(if(span_attributes['http.response.status_code'] = '', span_attributes['http.status_code'], span_attributes['http.response.status_code'])) >= 500)"
          : "status_code = 2";
      const baseExpression = tokenValue
        ? `sum(${tokenValue})`
        : panel.measure === "input_output_ratio"
          ? `sum(${inputTokens}) / nullIf(sum(${outputTokens}), 0)`
          : panel.measure === "success_rate"
            ? `100.0 * countIf(NOT (${traceFailure})) / nullIf(count(), 0)`
            : panel.measure === "count"
              ? "count()"
              : panel.measure === "error_rate"
                ? `if(count() > 0, 100.0 * countIf(${panel.source === "traces" ? traceFailure : "severity_number >= 17"}) / count(), 0)`
                : panel.source === "metrics" && panel.aggregation !== "sum"
                  ? resolveAggregationExpression(panel.aggregation, bucketMs)
                  : aggregate;
      const expression =
        panel.source === "metrics" && panel.metricTransform === "cpu_busy"
          ? `(1 - (${baseExpression})) * 100`
          : panel.source === "metrics" && panel.metricTransform === "percent"
            ? `(${baseExpression}) * 100`
            : baseExpression;
      const bucketExpression = `least(59, intDiv(toUnixTimestamp64Milli(${timeColumn}) - ${startAtUtc.getTime()}, ${bucketMs}))`;
      const rateQuery =
        panel.source === "metrics" && panel.aggregation === "rate_per_sec";
      const rateRows = `SELECT ${timeColumn}, start_time, aggregation_temporality, ${groupExpression} AS name, cityHash64(host_id, host_name, service_name, deployment_environment, aggregation_temporality, toString(arraySort(arrayZip(mapKeys(attributes), mapValues(attributes))))) AS stream, ${numeric} AS counter, lagInFrame(toNullable(${numeric})) OVER (PARTITION BY stream ORDER BY ${timeColumn} ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS previous, lagInFrame(toNullable(toUnixTimestamp64Milli(${timeColumn}))) OVER (PARTITION BY stream ORDER BY ${timeColumn} ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS previous_time FROM ${table} WHERE ${where.join(" AND ")} AND is_monotonic = true AND ${numeric} >= 0`;
      const rates = `SELECT *, if(aggregation_temporality = 'delta', counter, if(counter >= previous, counter - previous, counter)) AS delta, (toUnixTimestamp64Milli(${timeColumn}) - if(aggregation_temporality = 'delta', toUnixTimestamp64Milli(start_time), previous_time)) / 1000.0 AS elapsed_seconds FROM (${rateRows}) WHERE (aggregation_temporality = 'delta' AND toUnixTimestamp64Milli(start_time) > 0 AND start_time < ${timeColumn}) OR (aggregation_temporality != 'delta' AND previous IS NOT NULL AND previous_time < toUnixTimestamp64Milli(${timeColumn}))`;
      const isTimeSeries = panel.visualization === "time_series";
      // One scan per panel. GROUPING SETS evaluates the panel's own aggregate
      // over the same rows for each bucket/series, each series, and the
      // overall total, instead of merging partial states. Levels: 0 = bucket
      // value, 2 = series summary, 3 = overall total. Without a group-by the
      // series name is the constant 'All', which can't be a grouping key, so
      // the overall total doubles as the series summary.
      const grouped = groupExpression !== "'All'";
      const levelRows = rateQuery
        ? `SELECT multiIf(grouping(stream_level, bucket${grouped ? ", name" : ""}) != 0, if(stream_level = 0, -1, 3), stream_level) AS level, bucket, ${grouped ? "name" : "'All'"} AS name, sum(stream_value) AS level_value, [] AS level_units, count() AS level_rows FROM (SELECT ${isTimeSeries ? `if(grouping(bucket, ${grouped ? "name, " : ""}stream) = 0, 0, 2)` : "2"} AS stream_level, ${isTimeSeries ? bucketExpression : "0"} AS bucket${grouped ? ", name" : ""}, stream, sum(delta) / nullIf(sum(elapsed_seconds), 0) AS stream_value FROM (${rates}) GROUP BY GROUPING SETS (${isTimeSeries ? `(bucket, ${grouped ? "name, " : ""}stream), ` : ""}(${grouped ? "name, " : ""}stream))) GROUP BY GROUPING SETS ((stream_level, bucket${grouped ? ", name" : ""}), (stream_level))`
        : `SELECT ${isTimeSeries ? (grouped ? "multiIf(grouping(bucket, name) = 0, 0, grouping(bucket, name) = 2, 2, 3)" : "if(grouping(bucket) = 0, 0, 3)") : grouped ? "if(grouping(name) = 0, 2, 3)" : "3"} AS level, ${isTimeSeries ? bucketExpression : "0"} AS bucket, ${groupExpression} AS name, ${expression} AS level_value, ${panel.source === "metrics" ? "groupUniqArray(metric_unit)" : "[]"} AS level_units, count() AS level_rows FROM ${table} WHERE ${where.join(" AND ")}${isTimeSeries || grouped ? ` GROUP BY GROUPING SETS (${isTimeSeries ? `(bucket${grouped ? ", name" : ""}), ` : ""}${grouped ? "(name), " : ""}())` : ""}`;
      // The total row sorts first, followed by the top 8 series.
      const rows = await (
        await clickhouse.query({
          format: "JSONEachRow",
          query: `SELECT is_total, name, value, buckets, units, matched, count() OVER () - 1 AS groups FROM (SELECT level = 3 AS is_total, name, anyIf(level_value, level != 0) AS value, groupArrayIf((bucket, level_value), level = 0) AS buckets, anyIf(level_units, level != 0) AS units, sumIf(level_rows, level != 0) AS matched FROM (${levelRows}) WHERE level >= 0 GROUP BY is_total, name) ORDER BY is_total DESC, value DESC${rateQuery ? "" : ", name"} LIMIT 9`,
          query_params: bindings.query_params,
        })
      ).json<{
        is_total: number;
        name: string;
        value: number | string | null;
        buckets: [number, number | string | null][];
        units: string[];
        matched: number | string;
        groups: number | string;
      }>();
      const totalRow = rows[0]?.is_total ? rows[0] : undefined;
      const summaries =
        grouped || rateQuery
          ? rows.filter((row) => !row.is_total)
          : totalRow && Number(totalRow.matched) > 0
            ? [
                {
                  name: "All",
                  value: totalRow.value,
                  buckets: rows.find((row) => !row.is_total)?.buckets ?? [],
                },
              ]
            : [];
      const coverage = {
        value: totalRow ? totalRow.value : panel.measure === "count" ? 0 : null,
        groups: grouped
          ? Math.max(0, Number(rows[0]?.groups ?? 0))
          : summaries.length,
        units: totalRow?.units ?? [],
      };
      if ((coverage?.units.length ?? 0) > 1)
        return err(
          "This metric has conflicting units. Choose a metric with one consistent unit.",
        );
      const sourceUnit = tokenValue
        ? "tokens"
        : panel.measure === "success_rate" ||
            panel.measure === "error_rate" ||
            ["percent", "cpu_busy"].includes(panel.metricTransform ?? "none")
          ? "%"
          : panel.measure === "duration"
            ? "ms"
            : panel.source === "metrics"
              ? `${coverage?.units[0] ?? ""}${rateQuery && coverage?.units[0] && coverage.units[0] !== "1" ? "/s" : ""}`
              : "";
      const displayUnit = resolvePanelUnit(sourceUnit, panel.unit);
      if (!displayUnit)
        return err("Choose a display unit compatible with this signal.");
      const previousWhere = [
        where[0],
        `${timeColumn} >= ${bindings.bindDateTime64("previous_start", new Date(startAtUtc.getTime() - (endAtUtc.getTime() - startAtUtc.getTime())))}`,
        `${timeColumn} < ${bindings.bindDateTime64("previous_end", startAtUtc)}`,
        ...where.slice(3),
      ];
      const previousSeriesFilter =
        panel.visualization === "stat" &&
        summaries.length &&
        panel.groupBy !== "none"
          ? ` AND (${groupExpression}) IN (${summaries.map((summary) => bindings.bindString("previous_series", summary.name)).join(",")})`
          : "";
      const previousRows =
        panel.visualization === "stat" && summaries.length
          ? await (
              await clickhouse.query({
                format: "JSONEachRow",
                query: rateQuery
                  ? `SELECT name, sum(value) AS value FROM (SELECT name, stream, sum(delta) / nullIf(sum(elapsed_seconds), 0) AS value FROM (${rates.replace(where.join(" AND "), `${previousWhere.join(" AND ")}${previousSeriesFilter}`)}) GROUP BY name, stream) GROUP BY name`
                  : `SELECT ${groupExpression} AS name, ${expression} AS value FROM ${table} WHERE ${previousWhere.join(" AND ")}${previousSeriesFilter} GROUP BY name`,
                query_params: bindings.query_params,
              })
            ).json<{ name: string; value: number | null }>()
          : [];
      const previousValues = new Map(
        previousRows.map((row) => [row.name, row.value]),
      );
      const numberOrNull = (value: unknown) =>
        value === null || !Number.isFinite(Number(value))
          ? null
          : Number(value);
      return ok({
        ...empty,
        unit: displayUnit.unit,
        total:
          isAdditivePanel(panel) && coverage?.value != null
            ? Number(coverage.value) * displayUnit.multiplier
            : null,
        seriesCount: Number(coverage?.groups ?? 0),
        series: (panel.visualization === "time_series"
          ? summaries.toSorted((left, right) =>
              left.name.localeCompare(right.name),
            )
          : summaries
        ).map((summary) => {
          const byBucket = new Map(
            summary.buckets.map(([bucket, value]) => [Number(bucket), value]),
          );
          return {
            name: summary.name,
            previousValue: previousValues.has(summary.name)
              ? previousValues.get(summary.name) === null
                ? null
                : numberOrNull(
                    Number(previousValues.get(summary.name)) *
                      displayUnit.multiplier,
                  )
              : panel.measure === "count" || tokenValue
                ? 0
                : null,
            value:
              summary.value === null
                ? null
                : numberOrNull(Number(summary.value) * displayUnit.multiplier),
            buckets: Array.from(
              {
                length: panel.visualization === "time_series" ? bucketCount : 0,
              },
              (_, index) => ({
                time: new Date(
                  startAtUtc.getTime() + index * bucketMs,
                ).toISOString(),
                value: byBucket.has(index)
                  ? byBucket.get(index) === null
                    ? null
                    : numberOrNull(
                        Number(byBucket.get(index)) * displayUnit.multiplier,
                      )
                  : panel.measure === "count" || tokenValue
                    ? 0
                    : null,
              }),
            ),
          };
        }),
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getPanelData: failed to query dashboard panel",
        error as Error,
      );
      return err("Failed to load panel data.");
    }
  };
export { createGetPanelData };
