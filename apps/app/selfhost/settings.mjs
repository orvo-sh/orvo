import { randomBytes } from "node:crypto";

/** Secrets an installation must keep for life, by file name. */
const secretVariables = {
  "postgres-password": { variable: "POSTGRES_PASSWORD", bytes: 24 },
  "clickhouse-password": { variable: "CLICKHOUSE_PASSWORD", bytes: 24 },
  "nats-password": { variable: "NATS_PASSWORD", bytes: 24 },
  "encryption-secret": { variable: "ENCRYPTION_SECRET", bytes: 32 },
  "auth-secret": { variable: "BETTER_AUTH_SECRET", bytes: 32 },
};

/**
 * @param {Record<string, string | undefined>} env
 * @param {Record<string, string>} stored
 * @returns {Record<string, string>}
 */
const resolveSecrets = (env, stored) =>
  Object.fromEntries(
    Object.entries(secretVariables).map(([file, { variable, bytes }]) => {
      const configured = env[variable]?.trim();
      const existing = stored[file];
      // The databases and saved credentials already depend on the stored value, so a
      // different one would lock the installation out of its own data.
      if (configured && existing && configured !== existing) {
        throw new Error(
          `${variable} is different from the value this installation already uses. Remove it from .env or restore the original value.`,
        );
      }
      return [
        file,
        existing || configured || randomBytes(bytes).toString("hex"),
      ];
    }),
  );

/** @param {string} name @param {string} value */
const parseUrl = (name, value) => {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      `${name} must be a full URL, such as https://orvo.example.com.`,
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${name} must start with http:// or https://.`);
  }
  return url;
};

/**
 * The public URLs, from the one setting the operator is most likely to have given.
 * @param {Record<string, string | undefined>} env
 */
const resolveUrls = (env) => {
  const domain = env.ORVO_DOMAIN?.trim();
  if (domain) {
    if (!/^[a-z0-9.-]+$/iu.test(domain)) {
      throw new Error(
        "ORVO_DOMAIN must be a hostname, such as orvo.example.com.",
      );
    }
    // The bundled proxy serves the dashboard and /v1/* ingest from one hostname.
    const url = `https://${domain.toLowerCase()}`;
    return { origin: url, ingestBaseUrl: url };
  }

  const origin = parseUrl(
    "ORIGIN",
    env.ORIGIN?.trim() || `http://localhost:${env.APP_PORT?.trim() || "3000"}`,
  );
  const configuredIngest = env.INGEST_BASE_URL?.trim();
  if (configuredIngest) {
    const ingest = parseUrl("INGEST_BASE_URL", configuredIngest);
    return {
      origin: origin.origin,
      ingestBaseUrl: ingest.href.replace(/\/$/u, ""),
    };
  }
  // Behind an operator's own HTTPS proxy, only they know where ingest is served.
  if (origin.protocol === "https:") {
    throw new Error(
      "INGEST_BASE_URL is required when ORIGIN uses https. Set it to the public URL that reaches port 4318.",
    );
  }
  return {
    origin: origin.origin,
    ingestBaseUrl: `http://${origin.hostname}:${env.INGEST_PORT?.trim() || "4318"}`,
  };
};

/**
 * @param {Record<string, string | undefined>} env
 * @param {Record<string, string>} [stored]
 * @returns {Record<string, string>}
 */
const resolveSettings = (env, stored = {}) => {
  const secrets = resolveSecrets(env, stored);
  const { origin, ingestBaseUrl } = resolveUrls(env);
  const postgresPassword = encodeURIComponent(secrets["postgres-password"]);
  const clickhousePassword = encodeURIComponent(secrets["clickhouse-password"]);
  return {
    ...secrets,
    "postgres-url": `postgresql://orvo:${postgresPassword}@postgres:5432/orvo`,
    "clickhouse-url": `http://orvo:${clickhousePassword}@clickhouse:8123/orvo`,
    origin,
    "ingest-base-url": ingestBaseUrl,
  };
};

export { resolveSettings, secretVariables };
