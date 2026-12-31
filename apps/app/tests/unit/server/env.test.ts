import { describe, expect, test } from "vitest";
import { parseServerEnv } from "$lib/server/env";

const validSecret = "a".repeat(32);

const baseEnv = {
  POSTGRES_URL: "postgresql://postgres:password@localhost:5432/orvo",
  ORIGIN: "https://app.example.test",
  INGEST_BASE_URL: "https://ingest.example.test",
  ENCRYPTION_SECRET: validSecret,
};

describe("server environment validation", () => {
  test("parses required runtime settings with optional integrations disabled", () => {
    const config = parseServerEnv(baseEnv);
    expect(config.postgresUrl).toBe(baseEnv.POSTGRES_URL);
    expect(config.origin).toBe(baseEnv.ORIGIN);
    expect(config.ingestBaseUrl).toBe(baseEnv.INGEST_BASE_URL);
    expect(config.authSecret).toBe(validSecret);
    expect(config.storage).toBeNull();
    expect(config.stripe).toBeNull();
    expect(config.deployment.selfHosted).toBe(false);
  });

  test("rejects missing required variables and invalid URLs", () => {
    expect(() => parseServerEnv({ ...baseEnv, POSTGRES_URL: "" })).toThrow(
      "POSTGRES_URL is required.",
    );
    expect(() => parseServerEnv({ ...baseEnv, ORIGIN: "not-a-url" })).toThrow(
      "ORIGIN must be a valid URL.",
    );
    expect(() => parseServerEnv({ ...baseEnv, INGEST_BASE_URL: "" })).toThrow(
      "INGEST_BASE_URL is required.",
    );
    expect(() =>
      parseServerEnv({ ...baseEnv, CDN_BASE_URL: "not-a-url" }),
    ).toThrow("CDN_BASE_URL must be a valid URL.");
    expect(() =>
      parseServerEnv({ ...baseEnv, ENCRYPTION_SECRET: "short" }),
    ).toThrow("ENCRYPTION_SECRET must be at least 32 characters");
    expect(() =>
      parseServerEnv({ ...baseEnv, BETTER_AUTH_SECRET: "short" }),
    ).toThrow("BETTER_AUTH_SECRET must be at least 32 characters");
  });

  test("requires complete Stripe config in cloud mode and ignores Stripe in self-hosted mode", () => {
    expect(() =>
      parseServerEnv({ ...baseEnv, STRIPE_SECRET_KEY: "sk_test_123" }),
    ).toThrow("STRIPE_SECRET_KEY is set, so billing also needs");

    const selfHosted = parseServerEnv({
      ...baseEnv,
      ORVO_DEPLOYMENT: "self-hosted",
      EMAIL_FROM: "Orvo <alerts@example.test>",
      STRIPE_SECRET_KEY: "sk_test_123",
    });
    expect(selfHosted.deployment.selfHosted).toBe(true);
    expect(selfHosted.stripe).toBeNull();
  });

  test("requires complete S3 config when storage credentials or endpoint are set", () => {
    expect(() =>
      parseServerEnv({
        ...baseEnv,
        S3_ENDPOINT: "https://r2.example.test",
        S3_ACCESS_KEY_ID: "key",
        S3_SECRET_ACCESS_KEY: "secret",
      }),
    ).toThrow(
      "S3 storage is partially configured; also set S3_REGION, S3_BUCKET_NAME.",
    );

    const configured = parseServerEnv({
      ...baseEnv,
      S3_ENDPOINT: "https://r2.example.test",
      S3_ACCESS_KEY_ID: "key",
      S3_SECRET_ACCESS_KEY: "secret",
      S3_REGION: "auto",
      S3_BUCKET_NAME: "cdn",
    });
    expect(configured.storage).toEqual({
      endpoint: "https://r2.example.test",
      accessKeyId: "key",
      secretAccessKey: "secret",
      region: "auto",
      bucket: "cdn",
    });
  });

  test("requires EMAIL_FROM in self-hosted mode", () => {
    expect(() =>
      parseServerEnv({ ...baseEnv, ORVO_DEPLOYMENT: "self-hosted" }),
    ).toThrow("EMAIL_FROM is required for self-hosting.");
  });
});
