import { getMetricAttributeColumns } from "./attribute-columns";
import type { ClickHouse } from "@repo/clickhouse";
import {
  derivedMetrics,
  getMetricAggregationOptions,
  type MetricAggregation,
} from "$lib/metric-definitions";
import {
  deploymentEnvironmentColumn,
  quote,
  toDateTime64,
} from "../shared/query-builders";

type MetricScope = {
  services?: { include: string[]; exclude: string[] };
  environments?: { include: string[]; exclude: string[] };
  scopes?: { include: string[]; exclude: string[] };
  spanNames?: { include: string[]; exclude: string[] };
  containerNames?: { include: string[]; exclude: string[] };
};

const metricScopeClauses = (
  scope: MetricScope = {},
  attributes: Record<string, { include: string[]; exclude: string[] }> = {},
  trace = false,
) => {
  const clauses: string[] = [];
  for (const [key, column] of Object.entries({
    services: "service_name",
    environments: deploymentEnvironmentColumn(),
    scopes: "scope_name",
    ...(trace ? { spanNames: "name" } : { containerNames: "container_name" }),
  })) {
    const values = scope[key as keyof MetricScope];
    if (values?.include.length)
      clauses.push(`${column} IN (${values.include.map(quote).join(",")})`);
    if (values?.exclude.length)
      clauses.push(`${column} NOT IN (${values.exclude.map(quote).join(",")})`);
  }
  const map = `mapUpdate(resource_attributes, ${trace ? "span_attributes" : "attributes"})`;
  const attributeColumns = getMetricAttributeColumns(trace);
  for (const [key, values] of Object.entries(attributes)) {
    if (attributeColumns[key]) {
      const column = attributeColumns[key];
      if (values.include.length)
        clauses.push(`${column} IN (${values.include.map(quote).join(",")})`);
      if (values.exclude.length)
        clauses.push(
          `${column} NOT IN (${values.exclude.map(quote).join(",")})`,
        );
      continue;
    }
    if (values.include.length)
      clauses.push(
        `mapContains(${map}, ${quote(key)}) AND ${map}[${quote(key)}] IN (${values.include.map(quote).join(",")})`,
      );
    if (values.exclude.length)
      clauses.push(
        `${map}[${quote(key)}] NOT IN (${values.exclude.map(quote).join(",")})`,
      );
  }
  return clauses;
};

const readMetricDefinition = async (
  clickhouse: ClickHouse,
  appId: string,
  name: string,
) => {
  const derived = derivedMetrics.find((item) => item.name === name);
  if (derived) return { ...derived, isMonotonic: Boolean(derived.isMonotonic) };
  if (name.startsWith("$")) return null;
  const result = await clickhouse.query({
    format: "JSONEachRow",
    // Resolves only when all retained rows agree on type, unit and monotonicity.
    query: `SELECT metric_type AS type, metric_unit AS unit, is_monotonic AS monotonic, any(description) AS description FROM metrics_raw WHERE app_id = ${quote(appId)} AND metric_name = ${quote(name)} GROUP BY type, unit, monotonic LIMIT 2`,
  });
  const rows = (await result.json()) as unknown as {
    type: string;
    unit: string;
    monotonic: boolean | number;
    description: string;
  }[];
  const row = rows.length === 1 ? rows[0] : undefined;
  return row
    ? {
        name,
        type: row.type,
        unit: row.unit,
        isMonotonic: Boolean(row.monotonic),
        description: row.description,
      }
    : null;
};

// Cumulative points become increments using each series' previous point,
// which may be far older than the window. Instead of windowing all history,
// the same statement finds a lower time bound that keeps, for every series in
// the window, its latest earlier point whenever that point can change the
// result: series with a point in the hour before the window keep it; other
// series keep their latest earlier point, or for a series whose first windowed
// point started inside the window, the latest earlier point with that same
// start_time (any other start_time is a reset, as is no previous point).
// Series whose first windowed point is delta never use a previous point. Hash
// matches can only add series, which only lowers bounds. All reads share one
// storage snapshot, so the bound always describes the rows being windowed.
// Servers without shared snapshots read all history as before.
const groupingSettings = {
  force_grouping_standard_compatibility: 1,
} as const;

const queryWithHistory = async (
  clickhouse: ClickHouse,
  input: MetricQueryInput,
  sql: { where: string[]; series: string },
  build: (history: { with: string; where: string[] }) => string,
  settings?: Record<string, number>,
) => {
  const start = toDateTime64(input.start);
  const near = toDateTime64(new Date(input.start.getTime() - 3_600_000));
  const key = `cityHash64(${sql.series})`;
  const where = sql.where.join(" AND ");
  const probe = `(SELECT tuple(if(countIf(found) > 0, minIf(previous, found), ${start}), groupArrayIf(tuple(service, key, first_start), NOT found)) FROM (SELECT any(service_name) AS service, ${key} AS key, countIf(time < ${start}) > 0 AS found, maxIf(time, time < ${start}) AS previous, argMinIf(tuple(start_time, aggregation_temporality = 'delta'), tuple(time, start_time, aggregation_temporality = 'delta'), time >= ${start}) AS first, first.1 AS first_start FROM metrics_raw WHERE ${where} AND time >= ${near} AND time < ${toDateTime64(input.end)} GROUP BY ${sql.series} HAVING countIf(time >= ${start}) > 0 AND NOT first.2))`;
  const continuing = `arrayFilter(m -> m.3 < ${start}, history_probe.2)`;
  const restarted = `arrayFilter(m -> m.3 >= ${start}, history_probe.2)`;
  const earlier = (filters: string[]) =>
    `SELECT any(service_name) AS service, ${key} AS key, max(time) AS previous FROM metrics_raw WHERE ${[where, `time < ${near}`, ...filters].join(" AND ")} GROUP BY ${sql.series}`;
  const deep = `(SELECT tuple(if(count() > 0, min(previous), ${start}), groupArray(key), groupArray(toUnixTimestamp64Milli(previous)), arrayDistinct(arrayFlatten(groupArray(services)))) FROM (SELECT key, min(previous) AS previous, groupUniqArray(service) AS services FROM (${earlier(
    [
      `service_name IN (SELECT arrayJoin(arrayMap(m -> m.1, ${continuing})))`,
      `${key} IN (SELECT arrayJoin(arrayMap(m -> m.2, ${continuing})))`,
    ],
  )} UNION ALL ${earlier([
    `service_name IN (SELECT arrayJoin(arrayMap(m -> m.1, ${restarted})))`,
    `start_time IN (SELECT arrayJoin(arrayMap(m -> m.3, ${restarted})))`,
    `(${key}, start_time) IN (SELECT arrayJoin(arrayMap(m -> (m.2, m.3), ${restarted})))`,
  ])}) GROUP BY key))`;
  // Servers before 25.6 cannot share one snapshot across subqueries.
  const supported = await clickhouse.query({
    format: "JSONEachRow",
    query:
      "SELECT 1 FROM system.settings WHERE name = 'enable_shared_storage_snapshot_in_query'",
  });
  if (!(await supported.json()).length)
    return clickhouse.query({
      format: "JSONEachRow",
      query: build({ with: "", where: [] }),
      ...(settings ? { clickhouse_settings: settings } : {}),
    });
  return clickhouse.query({
    format: "JSONEachRow",
    query: build({
      with: `${probe} AS history_probe, ${deep} AS history_deep, `,
      where: [
        "time >= least(history_probe.1, history_deep.1)",
        `(time >= history_probe.1 OR (service_name IN (SELECT arrayJoin(history_deep.4)) AND toUnixTimestamp64Milli(time) >= transform(${key}, history_deep.2, history_deep.3, toInt64(9223372036854775807))))`,
      ],
    }),
    clickhouse_settings: {
      ...settings,
      enable_shared_storage_snapshot_in_query: 1,
    },
  });
};

type MetricQueryInput = {
  appId: string;
  name: string;
  aggregation: MetricAggregation;
  start: Date;
  end: Date;
  bucketCount?: number;
  groupBy?: "none" | "service" | "environment" | "metric" | "container";
  scope?: MetricScope;
  attributes?: Record<string, { include: string[]; exclude: string[] }>;
};

// Callers that already resolved the definition for this app and metric name
// pass it in to avoid repeating the lookup within one request.
const runMetricQuery = async (
  clickhouse: ClickHouse,
  input: MetricQueryInput,
  resolvedDefinition?: NonNullable<
    Awaited<ReturnType<typeof readMetricDefinition>>
  >,
  withSummary = false,
): Promise<{
  rows: {
    bucket_index: number;
    group_key: string;
    value: number | null;
    points: number;
  }[];
  summary: number | null;
}> => {
  const definition =
    resolvedDefinition ??
    (await readMetricDefinition(clickhouse, input.appId, input.name));
  if (!definition) return { rows: [], summary: null };
  if (
    !getMetricAggregationOptions(definition).some(
      (option) => option.value === input.aggregation,
    )
  )
    throw new Error("Choose an aggregation supported by this metric.");
  const derived = derivedMetrics.find((metric) => metric.name === input.name);
  const trace = !!derived;
  if (
    withSummary &&
    (trace || input.aggregation === "current" || input.aggregation === "total")
  ) {
    const [chart, total] = await Promise.all([
      runMetricQuery(clickhouse, input, definition, false),
      runMetricQuery(
        clickhouse,
        { ...input, bucketCount: 1, groupBy: "none" },
        definition,
        false,
      ),
    ]);
    return { rows: chart.rows, summary: total.rows[0]?.value ?? null };
  }
  const buckets = input.bucketCount ?? 1;
  const totalMs = input.end.getTime() - input.start.getTime();
  const bucketMs = Math.max(Math.ceil(totalMs / buckets), 1);
  const time = trace ? "start_time" : "time";
  const group =
    input.groupBy === "service"
      ? "if(service_name = '', 'unknown service', service_name)"
      : input.groupBy === "environment"
        ? `if(empty(${deploymentEnvironmentColumn()}), 'unknown environment', ${deploymentEnvironmentColumn()})`
        : input.groupBy === "container"
          ? "if(container_id = '', container_name, container_id)"
          : quote(input.groupBy === "metric" ? input.name : "all");
  const bucket = `least(toInt32(intDiv(toUnixTimestamp64Milli(${time}) - ${input.start.getTime()}, ${bucketMs})), ${buckets - 1})`;
  const seconds = `greatest(least(${bucketMs}, ${totalMs} - bucket_index * ${bucketMs}) / 1000.0, 0.001)`;
  const summarySeconds = `greatest(${totalMs} / 1000.0, 0.001)`;
  const where = [
    `app_id = ${quote(input.appId)}`,
    ...metricScopeClauses(input.scope, input.attributes, trace),
  ];
  const range = [
    `${time} >= ${toDateTime64(input.start)}`,
    `${time} < ${toDateTime64(input.end)}`,
  ];
  let result: Awaited<ReturnType<ClickHouse["query"]>>;
  if (trace) {
    const count =
      input.name === "$request.error_count"
        ? "countIf(status_code = 2)"
        : "count()";
    const expressions: Record<string, string> = {
      "$request.count": count,
      "$request.error_count": count,
      "$request.error_rate": "100.0 * countIf(status_code = 2) / count()",
      "$request.duration": input.aggregation.startsWith("p")
        ? `quantileTDigest(${Number(input.aggregation.slice(1)) / 100})(duration_ns) / 1000000.0`
        : input.aggregation === "count"
          ? "count()"
          : `${input.aggregation}(duration_ns) / 1000000.0`,
    };
    let expression = expressions[input.name];
    if (input.aggregation === "rate_per_sec")
      expression = `${count} / ${seconds}`;
    if (input.aggregation === "rate_per_min")
      expression = `${count} / (${seconds} / 60.0)`;
    result = await clickhouse.query({
      format: "JSONEachRow",
      query: `SELECT ${bucket} AS bucket_index, ${group} AS group_key, ${expression} AS value, count() AS points FROM traces_raw WHERE ${[...where, ...range, "kind = 2"].join(" AND ")} GROUP BY bucket_index, group_key`,
    });
  } else {
    where.push(`metric_name = ${quote(input.name)}`, "bitAnd(flags, 1) = 0");
    const series = `tuple(service_name, deployment_environment, scope_name, scope_version, arraySort(arrayZip(mapKeys(resource_attributes),mapValues(resource_attributes))), arraySort(arrayZip(mapKeys(attributes),mapValues(attributes))))`;
    const numeric = "coalesce(value_double,toFloat64(value_int))";
    if (
      definition.type === "sum" &&
      definition.isMonotonic &&
      input.aggregation !== "total"
    ) {
      const delta = `if(aggregation_temporality = 'delta', v, if(previous_time > toDateTime64(0,3) AND previous_start = start_time AND v >= previous_value, v - previous_value, if(start_time >= ${toDateTime64(input.start)} OR previous_time > toDateTime64(0,3), v, NULL)))`;
      const activeSeconds = withSummary
        ? `if(grouping(bucket_index) = 1, ${summarySeconds}, ${seconds})`
        : seconds;
      let expression = "sum(increment)";
      if (input.aggregation === "rate_per_sec")
        expression += ` / ${activeSeconds}`;
      if (input.aggregation === "rate_per_min")
        expression += ` / (${activeSeconds} / 60.0)`;
      result = await queryWithHistory(
        clickhouse,
        input,
        { where, series },
        (history) =>
          `WITH ${history.with}points AS (SELECT *, ${numeric} AS v, lagInFrame(${numeric},1,NULL) OVER w AS previous_value, lagInFrame(time,1,toDateTime64(0,3)) OVER w AS previous_time, lagInFrame(start_time,1,toDateTime64(0,3)) OVER w AS previous_start FROM metrics_raw WHERE ${[...where, ...history.where, `time < ${toDateTime64(input.end)}`].join(" AND ")} WINDOW w AS (PARTITION BY ${series} ORDER BY time, start_time, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)) SELECT ${withSummary ? "grouping(bucket_index) AS is_summary, " : ""}${bucket} AS bucket_index, ${group} AS group_key, ${expression} AS value, count(increment) AS points FROM (SELECT *, ${delta} AS increment FROM points WHERE ${range.join(" AND ")}) ${withSummary ? "GROUP BY GROUPING SETS ((bucket_index, group_key), ())" : "GROUP BY bucket_index, group_key"} HAVING count(increment) > 0`,
        withSummary ? groupingSettings : undefined,
      );
    } else if (definition.type === "histogram") {
      return queryHistogram(
        clickhouse,
        input,
        {
          where,
          range,
          series,
          bucket,
          group,
        },
        withSummary,
      );
    } else if (
      input.aggregation === "current" ||
      input.aggregation === "total"
    ) {
      result = await clickhouse.query({
        format: "JSONEachRow",
        query: `SELECT bucket_index, group_key, ${input.aggregation === "total" ? "sum" : "max"}(latest) AS value, sum(points) AS points FROM (SELECT ${bucket} AS bucket_index, ${group} AS group_key, ${series} AS series_key, argMax(${numeric}, tuple(time,start_time)) AS latest, count() AS points FROM metrics_raw WHERE ${[...where, ...range, `isFinite(${numeric})`].join(" AND ")} GROUP BY bucket_index, group_key, series_key) GROUP BY bucket_index, group_key`,
      });
    } else {
      result = await clickhouse.query({
        format: "JSONEachRow",
        query: `SELECT ${withSummary ? "grouping(bucket_index) AS is_summary, " : ""}${bucket} AS bucket_index, ${group} AS group_key, ${input.aggregation}(${numeric}) AS value, count() AS points FROM metrics_raw WHERE ${[...where, ...range, `isFinite(${numeric})`].join(" AND ")} ${withSummary ? "GROUP BY GROUPING SETS ((bucket_index, group_key), ()) HAVING count() > 0" : "GROUP BY bucket_index, group_key"}`,
        ...(withSummary ? { clickhouse_settings: groupingSettings } : {}),
      });
    }
  }
  const raw = (await result.json()) as unknown as {
    is_summary?: number | string;
    bucket_index: number;
    group_key: string;
    value: number | string | null;
    points: number | string;
  }[];
  const rows: {
    bucket_index: number;
    group_key: string;
    value: number | null;
    points: number;
  }[] = [];
  let summary: number | null = null;
  for (const row of raw) {
    const value = row.value === null ? null : Number(row.value);
    if (value === null || !Number.isFinite(value)) continue;
    if (withSummary && Number(row.is_summary) === 1) {
      summary = value;
      continue;
    }
    rows.push({
      bucket_index: row.bucket_index,
      group_key: row.group_key,
      value,
      points: Number(row.points),
    });
  }
  return { rows, summary };
};

const queryMetric = async (
  clickhouse: ClickHouse,
  input: MetricQueryInput,
  resolvedDefinition?: NonNullable<
    Awaited<ReturnType<typeof readMetricDefinition>>
  >,
) => (await runMetricQuery(clickhouse, input, resolvedDefinition, false)).rows;

const queryMetricWithSummary = (
  clickhouse: ClickHouse,
  input: MetricQueryInput,
  resolvedDefinition?: NonNullable<
    Awaited<ReturnType<typeof readMetricDefinition>>
  >,
) => runMetricQuery(clickhouse, input, resolvedDefinition, true);

// Histogram bucket counts are interval counts, not cumulative Prometheus buckets.
const queryHistogram = async (
  clickhouse: ClickHouse,
  input: MetricQueryInput,
  sql: {
    where: string[];
    range: string[];
    series: string;
    bucket: string;
    group: string;
  },
  withSummary = false,
): Promise<{
  rows: {
    bucket_index: number;
    group_key: string;
    value: number | null;
    points: number;
  }[];
  summary: number | null;
}> => {
  const reset =
    "previous_time = toDateTime64(0,3) OR previous_start != start_time OR histogram_count < previous_count OR histogram_explicit_bounds != previous_bounds";
  const known = `aggregation_temporality = 'delta' OR previous_time > toDateTime64(0,3) OR start_time >= ${toDateTime64(input.start)}`;
  const deltaCount = `if(aggregation_temporality = 'delta' OR ${reset}, toFloat64(histogram_count), toFloat64(histogram_count) - toFloat64(previous_count))`;
  const deltaSum = `if(aggregation_temporality = 'delta' OR ${reset}, histogram_sum, histogram_sum - previous_sum)`;
  const deltaBuckets = `if(aggregation_temporality = 'delta' OR ${reset}, arrayMap(a -> toFloat64(a), histogram_bucket_counts), arrayMap((a,b) -> greatest(toFloat64(a) - toFloat64(b), 0), histogram_bucket_counts, previous_buckets))`;
  const cte = (history: { with: string; where: string[] }) =>
    `WITH ${history.with}points AS (SELECT *, lagInFrame(time,1,toDateTime64(0,3)) OVER w AS previous_time, lagInFrame(start_time,1,toDateTime64(0,3)) OVER w AS previous_start, lagInFrame(histogram_count,1,NULL) OVER w AS previous_count, lagInFrame(histogram_sum,1,NULL) OVER w AS previous_sum, lagInFrame(histogram_explicit_bounds,1,[]) OVER w AS previous_bounds, lagInFrame(histogram_bucket_counts,1,[]) OVER w AS previous_buckets FROM metrics_raw WHERE ${[...sql.where, ...history.where, `time < ${toDateTime64(input.end)}`].join(" AND ")} WINDOW w AS (PARTITION BY ${sql.series} ORDER BY time,start_time,id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)), deltas AS (SELECT *, ${deltaCount} AS delta_count, ${deltaSum} AS delta_sum, ${deltaBuckets} AS delta_buckets FROM points WHERE ${sql.range.join(" AND ")} AND (${known}))`;
  if (input.aggregation === "avg" || input.aggregation === "count") {
    const result = await queryWithHistory(
      clickhouse,
      input,
      sql,
      (history) =>
        `${cte(history)} SELECT ${withSummary ? "grouping(bucket_index) AS is_summary, " : ""}${sql.bucket} AS bucket_index, ${sql.group} AS group_key, ${input.aggregation === "count" ? "sum(delta_count)" : "sum(delta_sum) / nullIf(sum(delta_count),0)"} AS value, count() AS points FROM deltas ${withSummary ? "GROUP BY GROUPING SETS ((bucket_index, group_key), ()) HAVING count() > 0" : "GROUP BY bucket_index,group_key"}`,
      withSummary ? groupingSettings : undefined,
    );
    const raw = (await result.json()) as unknown as {
      is_summary?: number | string;
      bucket_index: number;
      group_key: string;
      value: number | null;
      points: number;
    }[];
    const rows: {
      bucket_index: number;
      group_key: string;
      value: number | null;
      points: number;
    }[] = [];
    let summary: number | null = null;
    for (const row of raw) {
      const value = row.value === null ? null : Number(row.value);
      if (withSummary && Number(row.is_summary) === 1) {
        summary = value;
        continue;
      }
      rows.push({
        bucket_index: row.bucket_index,
        group_key: row.group_key,
        value,
        points: Number(row.points),
      });
    }
    return { rows, summary };
  }
  const result = await queryWithHistory(
    clickhouse,
    input,
    sql,
    (history) =>
      `${cte(history)} SELECT ${withSummary ? "grouping(bucket_index) AS is_summary, " : ""}${sql.bucket} AS bucket_index, ${sql.group} AS group_key, histogram_explicit_bounds AS bounds, sumForEach(delta_buckets) AS counts, count() AS points FROM deltas ${withSummary ? "GROUP BY GROUPING SETS ((bucket_index, group_key, bounds), (bounds))" : "GROUP BY bucket_index,group_key,bounds"}`,
    withSummary ? groupingSettings : undefined,
  );
  const raw = (await result.json()) as unknown as {
    is_summary?: number | string;
    bucket_index: number;
    group_key: string;
    bounds: number[];
    counts: (number | string)[];
    points: number | string;
  }[];
  const percentiles = (
    bucketRows: {
      bucket_index: number;
      group_key: string;
      bounds: number[];
      counts: (number | string)[];
      points: number | string;
    }[],
  ) => {
    const grouped = new Map<
      string,
      {
        bucket_index: number;
        group_key: string;
        bounds: number[];
        counts: number[];
        points: number;
      }
    >();
    for (const row of bucketRows) {
      const key = JSON.stringify([row.bucket_index, row.group_key]);
      const existing = grouped.get(key);
      if (
        existing &&
        JSON.stringify(existing.bounds) !== JSON.stringify(row.bounds)
      )
        throw new Error(
          "Histogram bucket boundaries differ across matching series. Narrow the scope.",
        );
      grouped.set(key, {
        bucket_index: row.bucket_index,
        group_key: row.group_key,
        bounds: row.bounds,
        counts: row.counts.map(Number),
        points: Number(row.points),
      });
    }
    return [...grouped.values()].map((row) => {
      const count = row.counts.reduce((sum, value) => sum + value, 0);
      const rank = (count * Number(input.aggregation.slice(1))) / 100;
      let cumulative = 0;
      let value: number | null = null;
      for (let index = 0; index < row.counts.length && count > 0; index++) {
        const next = cumulative + row.counts[index];
        if (next >= rank) {
          const upper = row.bounds[index];
          const lower =
            index === 0 ? Math.min(0, upper ?? 0) : row.bounds[index - 1];
          value =
            upper === undefined
              ? lower
              : lower +
                ((upper - lower) * (rank - cumulative)) /
                  Math.max(row.counts[index], 1);
          break;
        }
        cumulative = next;
      }
      return {
        bucket_index: row.bucket_index,
        group_key: row.group_key,
        value,
        points: row.points,
      };
    });
  };
  const chartRaw: typeof raw = [];
  const summaryRaw: typeof raw = [];
  for (const row of raw) {
    if (withSummary && Number(row.is_summary) === 1)
      summaryRaw.push({ ...row, bucket_index: 0, group_key: "all" });
    else chartRaw.push(row);
  }
  const rows = percentiles(chartRaw);
  const summaryRows = withSummary ? percentiles(summaryRaw) : [];
  return { rows, summary: summaryRows[0]?.value ?? null };
};

export {
  metricScopeClauses,
  readMetricDefinition,
  queryMetric,
  queryMetricWithSummary,
};
export type { MetricScope, MetricQueryInput };
