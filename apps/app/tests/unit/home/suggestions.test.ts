import { describe, expect, it } from "vitest";
import { getHomeSuggestions } from "../../../src/routes/(dashboard)/a/[app_id]/home/home-suggestions";

const now = new Date("2027-01-01T12:00:00Z");
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const summary = { total: 1000, errorRate: 0, p95LatencyMs: 100 };
const quiet = {
  now,
  incidents: [],
  deployments: [],
  metrics: {
    buckets: Array.from({ length: 60 }, (_, index) => ({
      startAtUtc: ago(60 - index).toISOString(),
      total: 16,
      errors: 0,
    })),
    summary,
    baselineSummary: summary,
  },
  services: [],
};

describe("getHomeSuggestions", () => {
  it("falls back to a general question when nothing stands out", () => {
    expect(getHomeSuggestions(quiet)).toEqual([
      "What changed in the last 24 hours?",
    ]);
  });

  it("links an incident to a deployment only when it shipped just before", () => {
    const incidents = [{ title: "High error rate", openedAt: ago(10) }];
    const deployment = { service: "checkout", version: "v2" };
    const lead = (deployedAt: Date) =>
      getHomeSuggestions({
        ...quiet,
        incidents,
        deployments: [{ ...deployment, deployedAt }],
      })[0];
    expect(lead(ago(20))).toBe("Did checkout v2 cause the high error rate?");
    expect(lead(ago(5))).toBe("What is behind the high error rate?");
    expect(lead(ago(50))).toBe("What is behind the high error rate?");
  });

  it("puts failures, spikes and regressions first, with their numbers", () => {
    const buckets = quiet.metrics.buckets.map((bucket, index) =>
      index === 48 ? { ...bucket, errors: 12 } : bucket,
    );
    expect(
      getHomeSuggestions({
        ...quiet,
        metrics: {
          buckets,
          summary: { total: 1000, errorRate: 0.012, p95LatencyMs: 420 },
          baselineSummary: summary,
        },
        services: [
          { name: "payments", total: 300, errorRate: 0.042, p95LatencyMs: 90 },
          { name: "search", total: 700, errorRate: 0, p95LatencyMs: 1200 },
        ],
      }),
    ).toEqual([
      "Why is payments failing 4.2% of the time?",
      "What caused the error spike 12m ago?",
      "Why did p95 latency go from 100ms to 420ms?",
    ]);
  });

  it("ignores rates from a handful of traces", () => {
    expect(
      getHomeSuggestions({
        ...quiet,
        services: [
          { name: "cron", total: 2, errorRate: 0.5, p95LatencyMs: 9000 },
        ],
      }),
    ).toEqual(["What changed in the last 24 hours?"]);
  });
});
