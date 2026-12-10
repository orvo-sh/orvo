import { SpanKind, trace, type Span } from "@opentelemetry/api";
import type { tracing } from "@opentelemetry/sdk-node";

const createHttpServerSpanProcessor = () => {
  // SvelteKit's root is an INTERNAL child of the Node HTTP SERVER span.
  // Follow actual parent context, including intervening framework spans.
  const servers = new WeakMap<Span, Span>();
  const processor: tracing.SpanProcessor = {
    onStart: (span, parentContext) => {
      if (span.kind === SpanKind.SERVER) {
        servers.set(span, span);
        return;
      }
      const parent = trace.getSpan(parentContext);
      const server = parent && servers.get(parent);
      if (server?.isRecording()) servers.set(span, server);
    },
    onEnd: () => {},
    forceFlush: async () => {},
    shutdown: async () => {},
  };

  return {
    processor,
    setRoute: (span: Span, method: string, route: string | null) => {
      const server = servers.get(span);
      if (!route || !server?.isRecording()) return;
      // Route groups organize SvelteKit files but are not URL segments.
      const template = route.replace(/\/\([^/]+\)/g, "") || "/";
      server.setAttributes({
        "http.route": template,
        "http.request.method": method,
      });
      server.updateName(`${method} ${template}`);
    },
  };
};

export { createHttpServerSpanProcessor };
