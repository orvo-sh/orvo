// Keep detection independent of the icon assets: the service graph uses it too.
const technologyNames = {
  clickhouse: "ClickHouse",
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  mariadb: "MariaDB",
  mongodb: "MongoDB",
  redis: "Redis",
  sqlite: "SQLite",
  elasticsearch: "Elasticsearch",
  opensearch: "OpenSearch",
  kafka: "Apache Kafka",
  rabbitmq: "RabbitMQ",
  nats: "NATS",
  nodejs: "Node.js",
  go: "Go",
  python: "Python",
  dotnet: ".NET",
  php: "PHP",
  ruby: "Ruby",
  rust: "Rust",
  deno: "Deno",
  bun: "Bun",
  sveltekit: "SvelteKit",
  betterauth: "Better Auth",
  nextjs: "Next.js",
  express: "Express",
  fastify: "Fastify",
  django: "Django",
  flask: "Flask",
  stripe: "Stripe",
  github: "GitHub",
  openai: "OpenAI",
  anthropic: "Anthropic",
  resend: "Resend",
  twilio: "Twilio",
  slack: "Slack",
  discord: "Discord",
  cloudflare: "Cloudflare",
  supabase: "Supabase",
  sentry: "Sentry",
  vercel: "Vercel",
  clerk: "Clerk",
  auth0: "Auth0",
  datadog: "Datadog",
  posthog: "PostHog",
  notion: "Notion",
  shopify: "Shopify",
  linear: "Linear",
  google: "Google",
  paypal: "PayPal",
  brevo: "Brevo",
  mailgun: "Mailgun",
  pusher: "Pusher",
  algolia: "Algolia",
  intercom: "Intercom",
  hubspot: "HubSpot",
  airtable: "Airtable",
  neon: "Neon",
  upstash: "Upstash",
  aws: "AWS",
  azure: "Azure",
} as const;
type Technology = keyof typeof technologyNames;
const aliases: Record<string, Technology> = {
  postgres: "postgresql",
  pg: "postgresql",
  sqlite3: "sqlite",
  apache_kafka: "kafka",
  "rabbitmq.amqp": "rabbitmq",
  "nats.io": "nats",
  "node.js": "nodejs",
  node: "nodejs",
  "node.js runtime": "nodejs",
  golang: "go",
  cpython: "python",
  pypy: "python",
  svelte: "sveltekit",
  "better-auth": "betterauth",
  "next.js": "nextjs",
  next: "nextjs",
  ".net": "dotnet",
  dotnetcore: "dotnet",
  coreclr: "dotnet",
};
const resolveTechnology = (value?: string): Technology | null => {
  const key = value?.trim().toLowerCase() ?? "";
  if (Object.hasOwn(aliases, key)) return aliases[key];
  return Object.hasOwn(technologyNames, key) ? (key as Technology) : null;
};
const resolveUniqueTechnology = (values: string[]) => {
  const technologies = [...new Set(values.map(resolveTechnology))];
  return technologies.length === 1 ? technologies[0] : null;
};

// Match owned API domains, never substrings such as stripe.com.attacker.test.
const apiHosts: Record<string, Technology> = {
  "api.stripe.com": "stripe",
  "api.github.com": "github",
  "github.com": "github",
  "api.openai.com": "openai",
  "api.anthropic.com": "anthropic",
  "api.resend.com": "resend",
  "api.twilio.com": "twilio",
  "slack.com": "slack",
  "hooks.slack.com": "slack",
  "discord.com": "discord",
  "discordapp.com": "discord",
  "api.cloudflare.com": "cloudflare",
  "api.vercel.com": "vercel",
  "api.clerk.com": "clerk",
  "api.clerk.dev": "clerk",
  "api.notion.com": "notion",
  "api.linear.app": "linear",
  "api.brevo.com": "brevo",
  "api.mailgun.net": "mailgun",
  "api.eu.mailgun.net": "mailgun",
  "api.intercom.io": "intercom",
  "api.hubapi.com": "hubspot",
  "api.airtable.com": "airtable",
  "console.neon.tech": "neon",
  "api.upstash.com": "upstash",
  "api-m.paypal.com": "paypal",
  "api-m.sandbox.paypal.com": "paypal",
  "api.paypal.com": "paypal",
  "api.sandbox.paypal.com": "paypal",
  "app.posthog.com": "posthog",
  "us.i.posthog.com": "posthog",
  "eu.i.posthog.com": "posthog",
};
const apiDomains: Record<string, Technology> = {
  "supabase.co": "supabase",
  "sentry.io": "sentry",
  "auth0.com": "auth0",
  "datadoghq.com": "datadog",
  "datadoghq.eu": "datadog",
  "myshopify.com": "shopify",
  "googleapis.com": "google",
  "pusher.com": "pusher",
  "algolia.net": "algolia",
  "algolianet.com": "algolia",
  "upstash.io": "upstash",
  "amazonaws.com": "aws",
  "amazonaws.com.cn": "aws",
  "openai.azure.com": "openai",
  "services.ai.azure.com": "azure",
};
const getApiTechnology = (address?: string): Technology | null => {
  if (!address) return null;
  let host: string;
  try {
    host = new URL(
      address.includes("://") ? address : `https://${address}`,
    ).hostname
      .toLowerCase()
      .replace(/\.$/, "");
  } catch {
    return null;
  }
  if (Object.hasOwn(apiHosts, host)) return apiHosts[host];
  for (const [domain, technology] of Object.entries(apiDomains)) {
    if (host === domain || host.endsWith(`.${domain}`)) return technology;
  }
  return null;
};

type TechnologySpan = {
  trace_id?: string;
  service_name: string;
  kind: number;
  scope_name: string;
  span_attributes: Record<string, string>;
  resource_attributes: Record<string, string>;
};
const frameworkScopes: Record<string, Technology> = {
  sveltekit: "sveltekit",
  "better-auth": "betterauth",
  "@opentelemetry/instrumentation-express": "express",
  "@opentelemetry/instrumentation-fastify": "fastify",
  "@opentelemetry/instrumentation-next": "nextjs",
  "opentelemetry.instrumentation.django": "django",
  "opentelemetry.instrumentation.flask": "flask",
};
const getRuntimeTechnology = (attributes: Record<string, string>) =>
  resolveTechnology(attributes["process.runtime.name"]) ??
  resolveTechnology(attributes["telemetry.sdk.language"]);
const getSpanTechnology = (span: TechnologySpan) => {
  const a = span.span_attributes;
  const system = a["db.system.name"] || a["db.system"] || a["messaging.system"];
  if (system) return resolveTechnology(system);
  if (isDatabaseSpan(span)) return null;
  if (isHttpSpan(span)) {
    for (const address of [
      a["server.address"],
      a["url.full"],
      a["http.url"],
      a["http.host"],
      a["net.peer.name"],
    ]) {
      const technology = getApiTechnology(address);
      if (technology) return technology;
    }
  }
  return Object.hasOwn(frameworkScopes, span.scope_name)
    ? frameworkScopes[span.scope_name]
    : null;
};
const isDatabaseSpan = (span: TechnologySpan) =>
  Boolean(
    span.span_attributes["db.system.name"] ||
    span.span_attributes["db.system"] ||
    span.span_attributes["db.operation.name"] ||
    span.span_attributes["db.operation"],
  );
const isHttpSpan = (span: TechnologySpan) =>
  span.kind === 3 &&
  Boolean(
    span.span_attributes["http.request.method"] ||
    span.span_attributes["http.method"],
  );
const endpoint = (a: Record<string, string>) => {
  let host = a["server.address"] || a["net.peer.name"];
  let port = a["server.port"] || a["net.peer.port"];
  if (!host || !port) {
    try {
      const url = new URL(a["url.full"] || a["http.url"]);
      host ||= url.hostname;
      port ||=
        url.port ||
        (url.protocol === "https:"
          ? "443"
          : url.protocol === "http:"
            ? "80"
            : "");
    } catch {
      /* No complete endpoint; do not infer a relationship. */
    }
  }
  return host && port ? `${host.toLowerCase()}:${port}` : null;
};
const isDependencyTransport = (
  span: TechnologySpan,
  parent?: TechnologySpan,
) => {
  if (
    !parent ||
    ![3, 4].includes(parent.kind) ||
    span.service_name !== parent.service_name ||
    span.trace_id !== parent.trace_id ||
    !isHttpSpan(span)
  )
    return false;
  const a = span.span_attributes;
  const p = parent.span_attributes;
  if (a["db.system.name"] || a["db.system"] || a["messaging.system"])
    return false;
  if (!(p["db.system.name"] || p["db.system"] || p["messaging.system"]))
    return false;
  const destination = endpoint(a);
  return destination !== null && destination === endpoint(p);
};
const getWaterfallTechnology = (
  span: TechnologySpan,
  parent?: TechnologySpan,
) => {
  if (isDependencyTransport(span, parent)) return null;
  const technology = getSpanTechnology(span);
  if (technology) {
    // Framework lifecycle work gets one landmark per contiguous branch.
    if (
      Object.hasOwn(frameworkScopes, span.scope_name) &&
      technology === frameworkScopes[span.scope_name] &&
      parent?.service_name === span.service_name &&
      parent.trace_id === span.trace_id &&
      getSpanTechnology(parent) === technology
    )
      return null;
    return technology;
  }
  if (isDatabaseSpan(span) || [3, 4].includes(span.kind)) return null;
  // A runtime belongs to the service boundary, never every internal span.
  return !parent || parent.service_name !== span.service_name
    ? getRuntimeTechnology(span.resource_attributes)
    : null;
};
export {
  technologyNames,
  resolveTechnology,
  resolveUniqueTechnology,
  getApiTechnology,
  isDatabaseSpan,
  getRuntimeTechnology,
  getSpanTechnology,
  getWaterfallTechnology,
  isHttpSpan,
  isDependencyTransport,
};
export type { Technology, TechnologySpan };
