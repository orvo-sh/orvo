import { describe, expect, test } from "vitest";
import { getCapabilities } from "$lib/server/capabilities";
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

  test("keeps Scout visible on Orvo Cloud when its provider is missing", () => {
    const config = parseServerEnv({ ...baseEnv, OPENAI_API_KEY: "" });
    expect(config.deployment.selfHosted).toBe(false);
    expect(getCapabilities(config).scout).toBe(true);
  });

  describe("self-hosted", () => {
    const selfHosted = { ...baseEnv, ORVO_DEPLOYMENT: "self-hosted" };

    test("starts with every optional feature off and sign-up by invitation", () => {
      const config = parseServerEnv(selfHosted);
      expect(config.deployment.inviteOnly).toBe(true);
      expect(Object.values(getCapabilities(config))).not.toContain(true);
      expect(
        parseServerEnv({ ...selfHosted, ORVO_ALLOW_SIGNUP: "true" }).deployment
          .inviteOnly,
      ).toBe(false);
    });

    test("turns on exactly what is configured", () => {
      const capabilities = getCapabilities(
        parseServerEnv({
          ...selfHosted,
          SMTP_URL: "smtp://user:pass@mail.example.test:587",
          EMAIL_FROM: "Orvo <alerts@example.test>",
          OPENAI_API_KEY: "key",
          GITHUB_CLIENT_ID: "id",
          GITHUB_CLIENT_SECRET: "secret",
        }),
      );
      expect(capabilities).toEqual({
        billing: false,
        email: true,
        feedback: false,
        github: true,
        scout: true,
        slack: false,
        statusPages: false,
        uploads: false,
        uptime: false,
      });
      expect(
        getCapabilities(
          parseServerEnv({
            ...selfHosted,
            OPENAI_API_KEY: "key",
            SELF_HOSTED_SCOUT_CREDITS: "0",
          }),
        ).scout,
      ).toBe(false);
    });

    test("keeps the bucket path when building file URLs", () => {
      const urlFor = (CDN_BASE_URL: string) =>
        new URL(
          "uploads/logo.png",
          parseServerEnv({
            ...baseEnv,
            CDN_BASE_URL,
          }).cdnBaseUrl,
        ).href;
      expect(urlFor("https://s3.example.test/orvo")).toBe(
        "https://s3.example.test/orvo/uploads/logo.png",
      );
      expect(urlFor("https://cdn.example.test")).toBe(
        "https://cdn.example.test/uploads/logo.png",
      );
    });

    test.each([
      [{ EMAIL_FROM: "a@example.test" }, "SMTP_URL or RESEND_API_KEY"],
      [{ RESEND_API_KEY: "key" }, "needs EMAIL_FROM"],
      [
        { RESEND_API_KEY: "key", SMTP_URL: "smtp://host", EMAIL_FROM: "a@b.c" },
        "not both",
      ],
      [
        { SMTP_URL: "mail.example.test", EMAIL_FROM: "a@b.c" },
        "must look like",
      ],
      [{ GITHUB_CLIENT_ID: "id" }, "also set GITHUB_CLIENT_SECRET"],
      [
        { SLACK_CLIENT_ID: "id", SLACK_CLIENT_SECRET: "secret" },
        "also set SLACK_SIGNING_SECRET",
      ],
    ])(
      "names what is missing from half-configured features: %o",
      (env, message) => {
        expect(() => parseServerEnv({ ...selfHosted, ...env })).toThrow(
          message,
        );
      },
    );
  });
});
