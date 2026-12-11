import type { ClickHouse } from "@repo/clickhouse";
import { genId } from "@repo/utils";

const dateTime = (date: Date) =>
  date.toISOString().replace("T", " ").slice(0, 23);

const buildSpan = ({
  appId,
  traceId,
  spanId,
  name,
  startTime,
  parentSpanId = "",
  service = "checkout",
}: {
  appId: string;
  traceId: string;
  spanId: string;
  name: string;
  startTime: Date;
  parentSpanId?: string;
  service?: string;
}) => {
  const timestamp = dateTime(startTime);

  return {
    id: genId("span"),
    app_id: appId,
    ingestion_key_id: "trace-fixture",
    received_at: timestamp,
    expires_at: dateTime(new Date(startTime.getTime() + 86_400_000)),
    trace_id: traceId,
    span_id: spanId,
    parent_span_id: parentSpanId,
    name,
    kind: 0,
    status_code: 0,
    span_attributes: {} as Record<string, string>,
    resource_attributes: {} as Record<string, string>,
    scope_name: "",
    start_time: timestamp,
    end_time: dateTime(new Date(startTime.getTime() + 100)),
    duration_ns: 100_000_000,
    service_name: service,
    deployment_environment: "test",
    events_json: "[]",
    links_json: "[]",
  };
};

const insertSpans = async (
  clickhouse: ClickHouse,
  rows: ReturnType<typeof buildSpan>[],
) => {
  await clickhouse.insert({
    table: "traces_raw",
    values: rows,
    format: "JSONEachRow",
  });
};

export { buildSpan, insertSpans };
