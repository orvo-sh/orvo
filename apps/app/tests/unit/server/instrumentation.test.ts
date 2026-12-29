import { afterAll, expect, test } from "vitest";
import { context, trace, SpanStatusCode } from "@opentelemetry/api";
import { node, tracing } from "@opentelemetry/sdk-node";
import { Instrument, recordError } from "$lib/instrumentation";

const exporter = new tracing.InMemorySpanExporter();
const provider = new node.NodeTracerProvider({
  spanProcessors: [new tracing.SimpleSpanProcessor(exporter)],
});
provider.register();

afterAll(async () => {
  await provider.shutdown();
  trace.disable();
  context.disable();
});

test("handled failures keep their error status and successful calls remain unset", async () => {
  @Instrument({ prefix: "test" })
  class Service {
    async handled() {
      recordError(new Error("synthetic failure"));
      return { success: false };
    }
    async success() {
      return { success: true };
    }
    async thrown() {
      throw new Error("synthetic thrown failure");
    }
  }
  const service = new Service();
  expect(await service.handled()).toEqual({ success: false });
  expect(await service.success()).toEqual({ success: true });
  await expect(service.thrown()).rejects.toThrow("synthetic thrown failure");
  await provider.forceFlush();
  const spans = exporter.getFinishedSpans();
  expect(spans.find((span) => span.name === "test.handled")?.status.code).toBe(
    SpanStatusCode.ERROR,
  );
  expect(spans.find((span) => span.name === "test.success")?.status.code).toBe(
    SpanStatusCode.UNSET,
  );
  expect(spans.find((span) => span.name === "test.thrown")?.status.code).toBe(
    SpanStatusCode.ERROR,
  );
});
