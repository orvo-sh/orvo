import { describe, expect, it } from "vitest";

import {
  presentComponents,
  statusFreshness,
  statusPageSlugSchema,
  worstComponentStatus,
} from "../src/status-page";

const now = Date.parse("2026-12-31T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const component = (monitored: boolean) => ({
  key: "c",
  name: "API",
  description: null,
  group: null,
  status: "operational" as const,
  monitored,
  uptime: 100,
  days: [],
});

describe("statusFreshness", () => {
  it("is fresh when the publisher and probes are recent", () => {
    expect(
      statusFreshness({
        heartbeat: { at: minutesAgo(1), probesSeenAt: minutesAgo(1) },
        snapshot: { generatedAt: minutesAgo(10), components: [component(true)] },
        now,
      }).delayed,
    ).toBe(false);
  });

  it("is delayed when the publisher stopped", () => {
    expect(
      statusFreshness({
        heartbeat: { at: minutesAgo(9), probesSeenAt: minutesAgo(9) },
        snapshot: { generatedAt: minutesAgo(20), components: [component(true)] },
        now,
      }).delayed,
    ).toBe(true);
  });

  it("is delayed when probes stopped but Orvo still publishes", () => {
    expect(
      statusFreshness({
        heartbeat: { at: minutesAgo(1), probesSeenAt: minutesAgo(12) },
        snapshot: { generatedAt: minutesAgo(1), components: [component(true)] },
        now,
      }).delayed,
    ).toBe(true);
  });

  it("ignores probes for pages with only manual components", () => {
    expect(
      statusFreshness({
        heartbeat: { at: minutesAgo(1), probesSeenAt: null },
        snapshot: { generatedAt: minutesAgo(1), components: [component(false)] },
        now,
      }).delayed,
    ).toBe(false);
  });

  it("presents monitored components as unknown when delayed", () => {
    const [monitored, manual] = presentComponents(
      { components: [component(true), component(false)] },
      true,
    );
    expect(monitored!.status).toBe("unknown");
    expect(manual!.status).toBe("operational");
  });
});

describe("status page helpers", () => {
  it("picks the worst status", () => {
    expect(worstComponentStatus(["operational", "degraded", "maintenance"])).toBe("degraded");
    expect(worstComponentStatus([])).toBe("operational");
  });

  it("accepts DNS-safe slugs only", () => {
    expect(statusPageSlugSchema.parse("Acme-Status")).toBe("acme-status");
    expect(statusPageSlugSchema.safeParse("-acme").success).toBe(false);
    expect(statusPageSlugSchema.safeParse("ac").success).toBe(false);
  });
});
