import { env } from "$env/dynamic/private";
import { getDeployment } from "./deployment";

type EnvSource = Record<string, string | undefined>;

const requireEnv = (name: string, source: EnvSource = env): string => {
  const value = source[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required.`);
  }
  return value;
};

const requireUrlEnv = (name: string, source: EnvSource = env): string => {
  const value = requireEnv(name, source);
  try {
    new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL.`);
  }
  return value;
};

const optionalUrlEnv = (
  name: string,
  source: EnvSource = env,
): string | undefined => {
  const value = source[name]?.trim();
  if (!value) {
    return undefined;
  }
  try {
    new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL.`);
  }
  return value;
};

const getEncryptionSecret = (source: EnvSource = env): string => {
  const value = source.ENCRYPTION_SECRET ?? "";
  if (value.trim().length < 32) {
    throw new Error(
      "ENCRYPTION_SECRET must be at least 32 characters. Generate one with `openssl rand -hex 32`.",
    );
  }
  return value;
};

const getAuthSecret = (source: EnvSource = env): string => {
  const value = source.BETTER_AUTH_SECRET ?? "";
  if (value !== "") {
    if (value.trim().length < 32) {
      throw new Error(
        "BETTER_AUTH_SECRET must be at least 32 characters. Generate one with `openssl rand -hex 32`.",
      );
    }
    return value;
  }
  return getEncryptionSecret(source);
};

const getStorageEnv = (source: EnvSource = env) => {
  const accessKeyId = source.S3_ACCESS_KEY_ID;
  const secretAccessKey = source.S3_SECRET_ACCESS_KEY;
  const endpoint = source.S3_ENDPOINT;
  const region = source.S3_REGION;
  const bucket = source.S3_BUCKET_NAME;

  if (!accessKeyId && !secretAccessKey && !endpoint) {
    return null;
  }

  if (!accessKeyId || !secretAccessKey || !endpoint || !region || !bucket) {
    const missing = [
      !accessKeyId && "S3_ACCESS_KEY_ID",
      !secretAccessKey && "S3_SECRET_ACCESS_KEY",
      !endpoint && "S3_ENDPOINT",
      !region && "S3_REGION",
      !bucket && "S3_BUCKET_NAME",
    ].filter((name): name is string => Boolean(name));
    throw new Error(
      `S3 storage is partially configured; also set ${missing.join(", ")}.`,
    );
  }

  return { accessKeyId, secretAccessKey, endpoint, region, bucket };
};

/**
 * Public status pages. The publisher writes snapshots to STATUS_PAGES_BUCKET through the same
 * S3 credentials as uploads; without it, status pages can be edited but are never published.
 */
const getStatusPagesEnv = (
  source: EnvSource,
  storage: ReturnType<typeof getStorageEnv>,
) => {
  const bucket = source.STATUS_PAGES_BUCKET;
  if (bucket && !storage) {
    throw new Error(
      "STATUS_PAGES_BUCKET is set, so status pages also need the S3_* storage settings.",
    );
  }
  const zoneId = source.CLOUDFLARE_SAAS_ZONE_ID;
  const apiToken = source.CLOUDFLARE_SAAS_API_TOKEN;
  if (Boolean(zoneId) !== Boolean(apiToken)) {
    throw new Error(
      "Set both CLOUDFLARE_SAAS_ZONE_ID and CLOUDFLARE_SAAS_API_TOKEN, or neither.",
    );
  }
  const domain = source.STATUS_PAGES_DOMAIN?.trim().toLowerCase() || null;
  return {
    storage: bucket && storage ? { ...storage, bucket } : null,
    /** Pages are served at {slug}.{domain}, e.g. acme.orvo.page. */
    domain,
    /** Without a domain, pages are served at {url}/s/{slug}. */
    baseUrl: optionalUrlEnv("STATUS_PAGES_URL", source) ?? null,
    /** Where customers point their custom domain's CNAME. */
    cnameTarget:
      source.STATUS_PAGES_CNAME_TARGET?.trim().toLowerCase() ||
      (domain ? `pages.${domain}` : null),
    cloudflare: zoneId && apiToken ? { zoneId, apiToken } : null,
  };
};

/** How the app sends email. Self-hosted installs can run without it. */
const getEmailEnv = (source: EnvSource) => {
  const resendApiKey = source.RESEND_API_KEY?.trim();
  const smtpUrl = source.SMTP_URL?.trim();
  const from = source.EMAIL_FROM?.trim();
  if (!resendApiKey && !smtpUrl) {
    if (from) {
      throw new Error(
        "EMAIL_FROM is set, so email also needs SMTP_URL or RESEND_API_KEY.",
      );
    }
    return null;
  }
  if (resendApiKey && smtpUrl) {
    throw new Error("Set either SMTP_URL or RESEND_API_KEY, not both.");
  }
  if (!from) {
    throw new Error(
      `${smtpUrl ? "SMTP_URL" : "RESEND_API_KEY"} is set, so email also needs EMAIL_FROM.`,
    );
  }
  if (smtpUrl && !/^smtps?:\/\/[^/]+/u.test(smtpUrl)) {
    throw new Error("SMTP_URL must look like smtp://user:password@host:587.");
  }
  return { resendApiKey, smtpUrl, from };
};

/** Fails when only some of an integration's variables are set, naming the rest. */
const requireTogether = (source: EnvSource, names: string[]) => {
  const missing = names.filter((name) => !source[name]?.trim());
  if (missing.length > 0 && missing.length < names.length) {
    throw new Error(
      `${names.find((name) => source[name]?.trim())} is set, so also set ${missing.join(", ")}.`,
    );
  }
};

const getStripeEnv = (source: EnvSource = env, selfHosted = false) => {
  const secretKey = source.STRIPE_SECRET_KEY;
  if (selfHosted || !secretKey) {
    return null;
  }

  const webhookSecret = source.STRIPE_WEBHOOK_SECRET;
  const proPriceId = source.STRIPE_PRO_PRICE_ID;
  const ingestOveragePriceId = source.STRIPE_INGEST_OVERAGE_PRICE_ID;
  const scoutOveragePriceId = source.STRIPE_SCOUT_OVERAGE_PRICE_ID;

  if (
    !webhookSecret ||
    !proPriceId ||
    !ingestOveragePriceId ||
    !scoutOveragePriceId
  ) {
    const missing = [
      !webhookSecret && "STRIPE_WEBHOOK_SECRET",
      !proPriceId && "STRIPE_PRO_PRICE_ID",
      !ingestOveragePriceId && "STRIPE_INGEST_OVERAGE_PRICE_ID",
      !scoutOveragePriceId && "STRIPE_SCOUT_OVERAGE_PRICE_ID",
    ].filter((name): name is string => Boolean(name));
    throw new Error(
      `STRIPE_SECRET_KEY is set, so billing also needs ${missing.join(", ")}.`,
    );
  }

  return {
    secretKey,
    webhookSecret,
    proPriceId,
    ingestOveragePriceId,
    scoutOveragePriceId,
  };
};

const parseServerEnv = (source: EnvSource = env) => {
  const deployment = getDeployment(
    source.ORVO_DEPLOYMENT,
    source.SELF_HOSTED_RETENTION_DAYS,
    source.SELF_HOSTED_SCOUT_CREDITS,
    source.ORVO_ALLOW_SIGNUP || undefined,
  );
  if (deployment.selfHosted) {
    requireTogether(source, ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"]);
    requireTogether(source, [
      "SLACK_CLIENT_ID",
      "SLACK_CLIENT_SECRET",
      "SLACK_SIGNING_SECRET",
    ]);
    if (getStorageEnv(source)) {
      requireTogether(source, ["S3_ENDPOINT", "CDN_BASE_URL"]);
    }
  }

  const postgresUrl = requireEnv("POSTGRES_URL", source);
  const origin = requireUrlEnv("ORIGIN", source);
  const ingestBaseUrl = requireUrlEnv("INGEST_BASE_URL", source);
  const encryptionSecret = getEncryptionSecret(source);
  const authSecret = getAuthSecret(source);
  const storage = getStorageEnv(source);
  const stripe = getStripeEnv(source, deployment.selfHosted);
  const statusPages = getStatusPagesEnv(source, storage);

  return {
    deployment,
    postgresUrl,
    clickhouseUrl: source.CLICKHOUSE_URL,
    origin,
    ingestBaseUrl,
    encryptionSecret,
    authSecret,
    authRateLimit: source.MODE !== "test",
    email: deployment.selfHosted
      ? getEmailEnv(source)
      : {
          resendApiKey: source.RESEND_API_KEY,
          smtpUrl: undefined,
          from: source.EMAIL_FROM,
        },
    // The slash keeps a bucket path, such as https://s3.example.com/orvo, in file URLs.
    cdnBaseUrl: optionalUrlEnv("CDN_BASE_URL", source)?.replace(/\/?$/u, "/"),
    storage,
    statusPages,
    stripe,
    github:
      source.GITHUB_CLIENT_ID && source.GITHUB_CLIENT_SECRET
        ? {
            clientId: source.GITHUB_CLIENT_ID,
            clientSecret: source.GITHUB_CLIENT_SECRET,
          }
        : undefined,
    slack: {
      clientId: source.SLACK_CLIENT_ID ?? "",
      clientSecret: source.SLACK_CLIENT_SECRET ?? "",
    },
    openai: {
      apiKey: source.OPENAI_API_KEY,
      model: source.OPENAI_MODEL || "gpt-6-luna",
      contextTokens: Number(source.OPENAI_CONTEXT_TOKENS || 128_000),
      outputReserveTokens: Number(
        source.OPENAI_OUTPUT_RESERVE_TOKENS || 32_000,
      ),
    },
  };
};

const getServerEnv = () => parseServerEnv(env);

export {
  getAuthSecret,
  getEncryptionSecret,
  getServerEnv,
  getStorageEnv,
  getStripeEnv,
  parseServerEnv,
  requireEnv,
  requireUrlEnv,
};
