import type { tracing } from "@opentelemetry/sdk-node";

// Orvo configures Better Auth's Drizzle adapter with provider: "pg". Better Auth
// records operations but omits the database system; postgres-js is not covered by
// the pg driver's auto-instrumentation. Enrich only these known adapter spans.
const createAuthDatabaseSpanProcessor = (): tracing.SpanProcessor => ({
  onStart: (span) => {
    if (
      span.instrumentationScope.name === "better-auth" &&
      typeof span.attributes["db.operation.name"] === "string" &&
      !span.attributes["db.system.name"] &&
      !span.attributes["db.system"]
    ) {
      span.setAttribute("db.system.name", "postgresql");
    }
  },
  onEnd: () => {},
  forceFlush: async () => {},
  shutdown: async () => {},
});

export { createAuthDatabaseSpanProcessor };
