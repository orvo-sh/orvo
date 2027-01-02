import { describe, expect, test } from "vitest";
import { resolveSettings } from "../../../selfhost/settings.mjs";

describe("self-hosted settings", () => {
  test("needs no configuration and keeps its secrets across restarts", () => {
    const first = resolveSettings({});
    expect(first.origin).toBe("http://localhost:3000");
    expect(first["ingest-base-url"]).toBe("http://localhost:4318");
    expect(first["encryption-secret"]).toHaveLength(64);
    expect(first["encryption-secret"]).not.toBe(first["auth-secret"]);
    expect(resolveSettings({}, first)).toEqual(first);
  });

  test("adopts secrets from an existing .env and escapes them in URLs", () => {
    const settings = resolveSettings({ POSTGRES_PASSWORD: "p@ss/word" });
    expect(settings["postgres-password"]).toBe("p@ss/word");
    expect(new URL(settings["postgres-url"]).password).toBe("p%40ss%2Fword");
  });

  test("refuses to replace a secret the installation already uses", () => {
    const stored = resolveSettings({});
    expect(() =>
      resolveSettings({ ENCRYPTION_SECRET: "b".repeat(64) }, stored),
    ).toThrow("ENCRYPTION_SECRET is different");
  });

  test("derives both public URLs from one setting", () => {
    expect(resolveSettings({ ORVO_DOMAIN: "orvo.example.com" })).toMatchObject({
      origin: "https://orvo.example.com",
      "ingest-base-url": "https://orvo.example.com",
    });
    expect(
      resolveSettings({
        ORIGIN: "http://192.168.1.20:3000",
        INGEST_PORT: "4400",
      }),
    ).toMatchObject({
      origin: "http://192.168.1.20:3000",
      "ingest-base-url": "http://192.168.1.20:4400",
    });
  });

  test("asks for the ingest URL behind a custom HTTPS proxy", () => {
    expect(() =>
      resolveSettings({ ORIGIN: "https://orvo.example.com" }),
    ).toThrow("INGEST_BASE_URL is required");
  });
});
