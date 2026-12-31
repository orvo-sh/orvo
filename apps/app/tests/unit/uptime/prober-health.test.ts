import { describe, expect, it } from "vitest";

import { findSilentRegions } from "$lib/server/services/uptime/methods/check-prober-health";

const now = Date.parse("2026-12-31T12:00:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60_000);
const regions = ["weur", "enam", "apac"] as const;

describe("findSilentRegions", () => {
  it("reports nothing while every region reports", () => {
    expect(
      findSilentRegions(
        regions.map((region) => ({ region, lastSeenAt: ago(1) })),
        now,
        regions,
      ),
    ).toEqual([]);
  });

  it("reports a region that went quiet while others keep probing", () => {
    expect(
      findSilentRegions(
        [
          { region: "weur", lastSeenAt: ago(1) },
          { region: "enam", lastSeenAt: ago(9) },
          { region: "apac", lastSeenAt: ago(1) },
        ],
        now,
        regions,
      ).map(({ region }) => region),
    ).toEqual(["enam"]);
  });

  it("reports a region that has never reported", () => {
    expect(
      findSilentRegions(
        [{ region: "weur", lastSeenAt: ago(1) }],
        now,
        regions,
      ).map(({ region }) => region),
    ).toEqual(["enam", "apac"]);
  });

  it("reports every region when all stop together", () => {
    expect(
      findSilentRegions(
        regions.map((region) => ({ region, lastSeenAt: ago(20) })),
        now,
        regions,
      ),
    ).toHaveLength(3);
  });

  it("stays quiet when nothing has been probed for an hour", () => {
    expect(findSilentRegions([], now, regions)).toEqual([]);
    expect(
      findSilentRegions(
        regions.map((region) => ({ region, lastSeenAt: ago(120) })),
        now,
        regions,
      ),
    ).toEqual([]);
  });
});
