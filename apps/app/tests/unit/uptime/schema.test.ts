import { describe, expect, it } from "vitest";

import { createUptimeMonitorInputSchema } from "$lib/server/services/uptime/schema";

const parse = (overrides: Record<string, unknown>) =>
  createUptimeMonitorInputSchema.safeParse({
    name: "API health",
    url: "https://api.example.com/health",
    ...overrides,
  });

describe("createUptimeMonitorInputSchema", () => {
  it("fills sensible defaults", () => {
    const result = parse({});
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      method: "GET",
      expectedStatus: ["200-299"],
      intervalSeconds: 60,
      timeoutMs: 10_000,
      failuresToDown: 2,
      successesToUp: 2,
      keyword: null,
    });
  });

  it.each([
    "http://localhost:3000/health",
    "http://127.0.0.1/",
    "http://10.0.0.5:8123/?query=SELECT%201",
    "http://172.20.1.1/",
    "http://192.168.1.10/",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/",
    "http://db.internal/",
    "ftp://example.com/file",
  ])("rejects %s", (url) => {
    expect(parse({ url }).success).toBe(false);
  });

  it("rejects unsupported intervals and status specs", () => {
    expect(parse({ intervalSeconds: 45 }).success).toBe(false);
    expect(parse({ expectedStatus: ["299-200"] }).success).toBe(false);
    expect(parse({ expectedStatus: ["2xx"] }).success).toBe(false);
  });
});
