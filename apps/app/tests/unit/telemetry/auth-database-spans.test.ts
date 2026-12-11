import { tracing } from "@opentelemetry/sdk-node";
import { expect, test } from "vitest";
import { createAuthDatabaseSpanProcessor } from "$lib/server/auth-database-spans";

test("Orvo's known Postgres auth adapter supplies database identity without relabelling other spans", async () => {
  const exporter = new tracing.InMemorySpanExporter();
  const provider = new tracing.BasicTracerProvider({
    spanProcessors: [
      createAuthDatabaseSpanProcessor(),
      new tracing.SimpleSpanProcessor(exporter),
    ],
  });
  const auth = provider.getTracer("better-auth");
  auth
    .startSpan("db findOne session", {
      attributes: { "db.operation.name": "findOne" },
    })
    .end();
  auth.startSpan("GET /get-session").end();
  auth
    .startSpan("explicit database", {
      attributes: { "db.operation.name": "findOne", "db.system": "redis" },
    })
    .end();
  provider
    .getTracer("unrelated")
    .startSpan("db findOne session", {
      attributes: { "db.operation.name": "findOne" },
    })
    .end();
  await provider.forceFlush();
  const spans = exporter.getFinishedSpans();
  expect(spans[0].attributes["db.system.name"]).toBe("postgresql");
  expect(
    spans.slice(1).map((span) => span.attributes["db.system.name"]),
  ).toEqual([undefined, undefined, undefined]);
  expect(spans[2].attributes["db.system"]).toBe("redis");
  await provider.shutdown();
});
