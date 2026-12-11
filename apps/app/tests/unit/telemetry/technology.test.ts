import { expect, test } from "vitest";
import {
  getApiTechnology,
  getSpanTechnology,
  getWaterfallTechnology,
  isDependencyTransport,
  resolveUniqueTechnology,
  type TechnologySpan,
} from "$lib/telemetry/technology";

const span = (overrides: Partial<TechnologySpan> = {}): TechnologySpan => ({
  trace_id: "trace",
  service_name: "api",
  kind: 1,
  scope_name: "orvo-app",
  span_attributes: {},
  resource_attributes: { "telemetry.sdk.language": "nodejs" },
  ...overrides,
});

test("framework landmarks restart at a new framework branch or service, without repeating lifecycle logos", () => {
  const framework = span({ scope_name: "sveltekit" });
  expect(getWaterfallTechnology(framework, span())).toBe("sveltekit");
  expect(getWaterfallTechnology(framework, framework)).toBeNull();
  expect(
    getWaterfallTechnology(framework, span({ scope_name: "better-auth" })),
  ).toBe("sveltekit");
  expect(
    getWaterfallTechnology(framework, { ...framework, service_name: "other" }),
  ).toBe("sveltekit");
  expect(getWaterfallTechnology(span())).toBe("nodejs");
  expect(getWaterfallTechnology(span(), span())).toBeNull();
});

test("database identity wins over instrumentation scope, but names and ports do not invent technology", () => {
  const db = span({
    scope_name: "better-auth",
    span_attributes: { "db.system.name": "postgresql", "db.system": "mysql" },
  });
  expect(getSpanTechnology(db)).toBe("postgresql");
  expect(getWaterfallTechnology(db, db)).toBe("postgresql");
  expect(
    getSpanTechnology(
      span({
        span_attributes: {
          "db.operation.name": "findOne",
          "server.port": "5432",
        },
      }),
    ),
  ).toBeNull();
  expect(
    getSpanTechnology(span({ scope_name: "sveltekit-untrusted" })),
  ).toBeNull();
  expect(resolveUniqueTechnology(["postgres", "postgresql"])).toBe(
    "postgresql",
  );
  expect(resolveUniqueTechnology(["postgresql", "mysql"])).toBeNull();
  expect(resolveUniqueTechnology(["postgresql", "unrecognised-db"])).toBeNull();
});

test("only HTTP transport with a matching complete endpoint within the same service and trace is quiet", () => {
  const parent = span({
    kind: 3,
    span_attributes: {
      "db.system": "clickhouse",
      "server.address": "DB.internal",
      "server.port": "8123",
    },
  });
  const child = span({
    kind: 3,
    scope_name: "@opentelemetry/instrumentation-http",
    span_attributes: {
      "http.method": "POST",
      "net.peer.name": "db.internal",
      "net.peer.port": "8123",
    },
  });
  expect(isDependencyTransport(child, parent)).toBe(true);
  expect(getWaterfallTechnology(child, parent)).toBeNull();
  expect(
    isDependencyTransport(
      {
        ...child,
        span_attributes: {
          "http.request.method": "POST",
          "url.full": "http://db.internal:8123/query?token=redacted",
        },
      },
      parent,
    ),
  ).toBe(true);
  expect(
    isDependencyTransport(
      {
        ...child,
        span_attributes: { ...child.span_attributes, "net.peer.port": "9000" },
      },
      parent,
    ),
  ).toBe(false);
  expect(
    isDependencyTransport(
      {
        ...child,
        span_attributes: {
          "http.method": "POST",
          "net.peer.name": "db.internal",
        },
      },
      parent,
    ),
  ).toBe(false);
  expect(
    isDependencyTransport({ ...child, service_name: "another" }, parent),
  ).toBe(false);
  expect(isDependencyTransport({ ...child, trace_id: "another" }, parent)).toBe(
    false,
  );
  expect(
    isDependencyTransport(
      {
        ...child,
        span_attributes: { ...child.span_attributes, "db.system": "redis" },
      },
      parent,
    ),
  ).toBe(false);
  expect(isDependencyTransport(child)).toBe(false);
});

test("common API providers resolve from exact hosts and tenant domains, including failed HTTP requests", () => {
  for (const [host, expected] of [
    ["api.stripe.com", "stripe"],
    ["API.GITHUB.COM:443", "github"],
    ["https://api.openai.com/v1/responses?redacted=1", "openai"],
    ["api.anthropic.com", "anthropic"],
    ["api.resend.com", "resend"],
    ["api.twilio.com", "twilio"],
    ["hooks.slack.com", "slack"],
    ["project.supabase.co", "supabase"],
    ["tenant.auth0.com", "auth0"],
    ["o123.ingest.us.sentry.io", "sentry"],
    ["store.myshopify.com", "shopify"],
    ["storage.googleapis.com", "google"],
    ["s3.us-east-1.amazonaws.com", "aws"],
    ["example.openai.azure.com", "openai"],
    ["api.linear.app", "linear"],
    ["api.notion.com", "notion"],
    ["api.cloudflare.com", "cloudflare"],
    ["us.i.posthog.com", "posthog"],
    ["api-m.paypal.com", "paypal"],
  ])
    expect(getApiTechnology(host)).toBe(expected);
  for (const host of [
    "api.stripe.com.attacker.test",
    "notgoogleapis.com",
    "stripe-api.internal",
    "stripe.com",
    "api.github.com@attacker.test",
    "localhost",
    "",
    "toString",
  ]) {
    expect(getApiTechnology(host)).toBeNull();
  }
  const request = span({
    kind: 3,
    scope_name: "@opentelemetry/instrumentation-http",
    span_attributes: {
      "http.method": "GET",
      "net.peer.name": "api.stripe.com",
    },
  });
  expect(getWaterfallTechnology(request, span())).toBe("stripe");
  expect(getSpanTechnology({ ...request, kind: 1 })).toBeNull();
  expect(
    getSpanTechnology({
      ...request,
      span_attributes: { "net.peer.name": "api.stripe.com" },
    }),
  ).toBeNull();
  expect(
    getSpanTechnology(
      span({
        scope_name: "better-auth",
        span_attributes: { "db.operation.name": "findOne" },
      }),
    ),
  ).toBeNull();
  const db = span({
    kind: 3,
    span_attributes: {
      "db.system": "opensearch",
      "server.address": "search.us-east-1.amazonaws.com",
      "server.port": "443",
    },
  });
  const transport = {
    ...request,
    span_attributes: {
      "http.method": "POST",
      "server.address": "search.us-east-1.amazonaws.com",
      "server.port": "443",
    },
  };
  expect(getWaterfallTechnology(transport, db)).toBeNull();
});
