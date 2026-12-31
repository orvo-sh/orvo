import { recordError } from "$lib/instrumentation";
import {
  getApiTechnology,
  resolveUniqueTechnology,
} from "$lib/telemetry/technology";
import type { ClickHouse } from "@repo/clickhouse";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { z } from "zod";

import { resolveTimeFilter } from "../../shared/time-filter";
import {
  dependencyAddress,
  dependencyName,
  dependencyTransportMatch,
} from "../dependency";
import { getServiceGraphInputSchema } from "../schema";
import {
  quote,
  toDateTime64,
  type RawServiceGraphEdgeRow,
  type RawServiceGraphNodeRow,
} from "../shared";

const createGetServiceGraph =
  ({ clickhouse, logger }: { clickhouse: ClickHouse; logger: Logger }) =>
  async (
    input: z.input<typeof getServiceGraphInputSchema>,
    context: { appId: string },
  ) => {
    const validated = getServiceGraphInputSchema.safeParse(input);
    if (!validated.success) return err(validated.error.message);

    try {
      const { startAtUtc, endAtUtc } = resolveTimeFilter(validated.data.time);
      // Both sides of every join must belong to this app and this time window.
      const scoped = `SELECT * FROM traces_raw
      WHERE app_id = ${quote(context.appId)}
        AND start_time >= ${toDateTime64(startAtUtc)}
        AND start_time <= ${toDateTime64(endAtUtc)}`;
      // A queue between services is drawn as a node on the path: publisher -> queue
      // (Producer spans) and queue -> reader (the readers' Consumer spans). The
      // direct publisher -> reader edge is still returned, tagged with `via`, so
      // a view that hides dependencies can draw it instead of the two hops.
      const queuePublish = (producer: string) =>
        `(${producer}kind = 4 AND ${producer}span_attributes['messaging.system'] != ''
          AND ${producer}span_attributes['db.system.name'] = '' AND ${producer}span_attributes['db.system'] = '')`;
      const queueHop = (producer: string, consumer: string) =>
        `(${queuePublish(producer)} AND ${consumer}kind = 5)`;
      const queueName = (producer: string) =>
        dependencyName(dependencyAddress(producer));
      const [nodesResult, edgesResult, externalResult, queueResult] =
        await Promise.all([
          clickhouse.query({
            format: "JSONEachRow",
            query: `SELECT service_name, count() AS total, countIf(status_code = 2) AS errors,
          quantile(0.95)(duration_ns / 1000000) AS p95_latency_ms,
          groupUniqArrayIf(
            coalesce(nullIf(resource_attributes['process.runtime.name'], ''), resource_attributes['telemetry.sdk.language']),
            resource_attributes['process.runtime.name'] != '' OR resource_attributes['telemetry.sdk.language'] != '') AS technology_names
          FROM (${scoped}) WHERE service_name != ''
          GROUP BY service_name ORDER BY total DESC, service_name LIMIT 51`,
          }),
          clickhouse.query({
            format: "JSONEachRow",
            query: `WITH scoped AS (${scoped})
          SELECT a.service_name AS source, b.service_name AS target,
            if(${queueHop("a.", "b.")}, ${queueName("a.")}, '') AS via,
            count() AS total, countIf(b.status_code = 2 OR (a.kind = 3 AND a.status_code = 2)) AS errors
          FROM scoped AS a INNER JOIN scoped AS b
            ON a.trace_id = b.trace_id AND a.span_id = b.parent_span_id
          WHERE a.service_name != b.service_name
            AND a.service_name != '' AND b.service_name != ''
          GROUP BY source, target, via ORDER BY total DESC, source, target, via LIMIT 101`,
          }),
          clickhouse.query({
            format: "JSONEachRow",
            // An outgoing span without an instrumented receiver is an observed dependency,
            // not evidence that the remote service is healthy (or even uninstrumented elsewhere).
            // URLs are reduced to hostnames in SQL; paths, query strings and userinfo never leave it.
            query: `WITH scoped AS (${scoped}), outgoing AS (
          SELECT a.service_name AS source, a.status_code AS status_code,
            a.duration_ns AS duration_ns,
            multiIf(
              a.span_attributes['db.system.name'] != '' OR a.span_attributes['db.system'] != '', 'database',
              a.span_attributes['messaging.system'] != '', 'messaging', 'external') AS dependency_kind,
            coalesce(nullIf(a.span_attributes['db.system.name'], ''), nullIf(a.span_attributes['db.system'], ''), a.span_attributes['messaging.system']) AS technology_name,
            ${dependencyAddress("a.")} AS address
          FROM scoped AS a LEFT ANTI JOIN scoped AS b
            ON a.trace_id = b.trace_id AND a.span_id = b.parent_span_id AND a.service_name != b.service_name
          LEFT JOIN scoped AS p ON a.trace_id = p.trace_id AND a.parent_span_id = p.span_id
          WHERE a.kind IN (3, 4) AND a.service_name != ''
            AND a.scope_name NOT IN ('@opentelemetry/instrumentation-net', '@opentelemetry/instrumentation-dns')
            AND NOT ${dependencyTransportMatch("a.", "p.")}
          UNION ALL
          -- Publishes that a traced service consumed still went through the queue.
          SELECT a.service_name AS source, a.status_code AS status_code,
            a.duration_ns AS duration_ns, 'messaging' AS dependency_kind,
            a.span_attributes['messaging.system'] AS technology_name,
            ${dependencyAddress("a.")} AS address
          FROM scoped AS a LEFT SEMI JOIN scoped AS b
            ON a.trace_id = b.trace_id AND a.span_id = b.parent_span_id
            AND a.service_name != b.service_name AND b.kind = 5
          WHERE a.service_name != '' AND ${queuePublish("a.")}
        ), destinations AS (
          SELECT source, status_code, duration_ns, dependency_kind, technology_name,
            ${dependencyName("address")} AS target
          FROM outgoing WHERE address != ''
        )
        SELECT source,
          target, dependency_kind, count() AS total, countIf(status_code = 2) AS errors,
          quantile(0.95)(duration_ns / 1000000) AS p95_latency_ms,
          groupUniqArrayIf(technology_name, technology_name != '') AS technology_names
        FROM destinations WHERE target != ''
        GROUP BY GROUPING SETS ((target, dependency_kind), (source, target, dependency_kind))
        ORDER BY source = '' DESC, total DESC, target, source LIMIT 101 BY source = ''`,
          }),
          clickhouse.query({
            format: "JSONEachRow",
            // Reader-side traffic: the readers' own outcome, not the publish.
            query: `WITH scoped AS (${scoped})
          SELECT ${queueName("p.")} AS queue, c.service_name AS target,
            count() AS total, countIf(c.status_code = 2) AS errors
          FROM scoped AS p INNER JOIN scoped AS c
            ON p.trace_id = c.trace_id AND p.span_id = c.parent_span_id
          WHERE ${queueHop("p.", "c.")}
            AND p.service_name != c.service_name AND c.service_name != ''
          GROUP BY queue, target HAVING queue != ''
          ORDER BY total DESC, queue, target LIMIT 101`,
          }),
        ]);
      const nodeRows = await nodesResult.json<RawServiceGraphNodeRow>();
      const edgeRows = await edgesResult.json<
        RawServiceGraphEdgeRow & { via: string }
      >();
      const queueRows = await queueResult.json<{
        queue: string;
        target: string;
        total: string | number;
        errors: string | number;
      }>();
      const externalRows = await externalResult.json<{
        source: string;
        target: string;
        dependency_kind: "external" | "database" | "messaging";
        total: string | number;
        errors: string | number;
        p95_latency_ms: string | number;
        technology_names: string[];
      }>();
      const nodes = [
        ...nodeRows.slice(0, 50).map((row) => {
          const technology = resolveUniqueTechnology(row.technology_names);
          return {
            id: row.service_name,
            name: row.service_name,
            kind: "service" as const,
            ...(technology ? { technology } : {}),
            total: Number(row.total),
            errors: Number(row.errors),
            errorRate:
              Number(row.total) > 0
                ? Number(row.errors) / Number(row.total)
                : 0,
            p95LatencyMs: Number(row.p95_latency_ms ?? 0),
          };
        }),
        ...externalRows
          .filter((row) => row.source === "")
          .slice(0, 50)
          .map((row) => {
            const technology =
              resolveUniqueTechnology(row.technology_names) ??
              (row.dependency_kind === "external"
                ? getApiTechnology(row.target)
                : null);
            return {
              id: `external:${row.dependency_kind}:${row.target}`,
              name: row.target,
              kind: row.dependency_kind,
              ...(technology ? { technology } : {}),
              total: Number(row.total),
              errors: Number(row.errors),
              errorRate:
                Number(row.total) > 0
                  ? Number(row.errors) / Number(row.total)
                  : 0,
              p95LatencyMs: Number(row.p95_latency_ms ?? 0),
            };
          }),
      ];
      const nodeIds = new Set(nodes.map((node) => node.id));
      const allEdges: {
        source: string;
        target: string;
        total: string | number;
        errors: string | number;
        via?: string;
      }[] = [
        ...edgeRows.map(({ via, ...row }) =>
          via ? { ...row, via: `external:messaging:${via}` } : row,
        ),
        ...queueRows.map((row) => ({
          source: `external:messaging:${row.queue}`,
          target: row.target,
          total: row.total,
          errors: row.errors,
        })),
        ...externalRows
          .filter((row) => row.source !== "")
          .map((row) => ({
            ...row,
            target: `external:${row.dependency_kind}:${row.target}`,
          })),
      ];
      const edges = allEdges
        .filter((row) => nodeIds.has(row.source) && nodeIds.has(row.target))
        .sort((a, b) => Number(b.total) - Number(a.total))
        .slice(0, 100)
        .map((row) => ({
          source: row.source,
          target: row.target,
          total: Number(row.total),
          errors: Number(row.errors),
          errorRate:
            Number(row.total) > 0 ? Number(row.errors) / Number(row.total) : 0,
          // Without its queue node (e.g. truncated) the edge is just direct.
          ...(row.via && nodeIds.has(row.via) ? { via: row.via } : {}),
        }));

      return ok({
        nodes,
        edges,
        truncated:
          nodeRows.length > 50 ||
          externalRows.filter((row) => row.source === "").length > 50 ||
          allEdges.length > 100,
        startAtUtc: startAtUtc.toISOString(),
        endAtUtc: endAtUtc.toISOString(),
      });
    } catch (error) {
      recordError(error);
      logger.error(
        "getServiceGraph: failed to fetch service graph",
        error as Error,
      );
      return err("Failed to fetch service graph.");
    }
  };

export { createGetServiceGraph };
