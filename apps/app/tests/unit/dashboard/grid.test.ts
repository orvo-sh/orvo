import { describe, expect, test } from "vitest";
import { overlaps, placePanel } from "$lib/dashboards/grid";
import {
  dashboardDefinitionSchema,
  type DashboardPanel,
} from "$lib/dashboards/schema";

const panel = (
  id: string,
  x: number,
  y: number,
  w = 12,
  h = 6,
): DashboardPanel => ({
  id,
  title: id,
  visualization: "stat",
  x,
  y,
  w,
  h,
  source: "traces",
  measure: "count",
  aggregation: "avg",
  metricName: "",
  service: "",
  environment: "",
  groupBy: "none",
  unit: "auto",
  text: "",
});
const valid = (panels: DashboardPanel[]) =>
  dashboardDefinitionSchema.safeParse({ name: "Test", panels }).success;

describe("dashboard grid", () => {
  test("keeps repeated moves and resizes non-overlapping and serializable", () => {
    let panels = Array.from({ length: 16 }, (_, index) =>
      panel(String(index), (index % 4) * 6, Math.floor(index / 4) * 4, 6, 4),
    );
    for (let i = 0; i < 80; i++) {
      const target = panels[i % panels.length];
      panels = placePanel(panels, target.id, {
        x: (i * 7) % 25,
        y: (i * 3) % 30,
        w: 4 + (i % 16),
        h: 3 + (i % 10),
      });
      expect(valid(panels)).toBe(true);
      expect(
        panels.every((a, index) =>
          panels.slice(index + 1).every((b) => !overlaps(a, b)),
        ),
      ).toBe(true);
    }
    expect(JSON.parse(JSON.stringify(panels))).toEqual(panels);
  });
  test("rejects overlaps and duplicate IDs at the save boundary", () => {
    expect(valid([panel("a", 0, 0), panel("b", 4, 0)])).toBe(false);
    expect(valid([panel("a", 0, 0), panel("a", 12, 0)])).toBe(false);
  });
});
