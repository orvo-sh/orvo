import { MemoryCache } from "@repo/cache";
import { err, ok } from "@repo/utils";
import { afterEach, expect, test, vi } from "vitest";
import { createGetCachedPanelData } from "$lib/server/services/dashboard/methods/get-cached-panel-data";
import type { createGetPanelData } from "$lib/server/services/dashboard/methods/get-panel-data";
import type { DashboardPanel } from "$lib/dashboards/schema";

const panel: DashboardPanel = {
  id: "a",
  title: "Count",
  visualization: "stat",
  x: 0,
  y: 0,
  w: 12,
  h: 6,
  source: "traces",
  measure: "count",
  aggregation: "avg",
  metricName: "",
  service: "",
  environment: "",
  groupBy: "none",
  unit: "auto",
  text: "",
};
const setup = () => {
  const load = vi.fn<ReturnType<typeof createGetPanelData>>(async () =>
    ok({
      series: [],
      logs: [],
      unit: "",
      total: 0,
      seriesCount: 0,
      queriedAt: new Date().toISOString(),
      startAt: "",
      endAt: "",
    }),
  );
  const cache = new MemoryCache<Awaited<ReturnType<typeof load>>>({
    ttlMs: 10_000,
    maxEntries: 10,
  });
  const get = createGetCachedPanelData({
    getPanelData: load,
    cache,
    run: (load) => load(),
    logger: { error: vi.fn() } as never,
  });
  return { load, get };
};
afterEach(() => vi.useRealTimers());

test("deduplicates matching signal requests while isolating apps and filters", async () => {
  vi.useFakeTimers();
  const { get, load } = setup();
  const input = { panel, timeRange: "last_hour" as const };
  await Promise.all([
    get(input, { appId: "app_a" }),
    get(
      {
        ...input,
        panel: { ...panel, id: "b", title: "Copy", x: 12, gaugeMax: 100 },
      },
      { appId: "app_a" },
    ),
  ]);
  expect(load).toHaveBeenCalledTimes(1);
  await get(input, { appId: "app_b" });
  await get(
    { ...input, panel: { ...panel, service: "api" } },
    { appId: "app_a" },
  );
  expect(load).toHaveBeenCalledTimes(3);
});

test("forced refresh bypasses cached values and failed results are retried", async () => {
  vi.useFakeTimers();
  const { get, load } = setup();
  const input = {
    panel,
    timeRange: "last_hour" as const,
    endAt: "2026-11-28T12:00:00.000Z",
  };
  await get(input, { appId: "app_a" });
  load.mockResolvedValueOnce(err("temporarily unavailable"));
  expect(
    await get({ ...input, fresh: true }, { appId: "app_a" }),
  ).toMatchObject({ success: false });
  await get(input, { appId: "app_a" });
  expect(load).toHaveBeenCalledTimes(3);
});

test("explicit time ranges remain exact and do not collide", async () => {
  const { get, load } = setup();
  const input = {
    panel,
    timeRange: "last_hour" as const,
    time: {
      kind: "range" as const,
      start: "2026-11-28T10:00:01.123Z",
      end: "2026-11-28T11:00:02.456Z",
    },
  };
  await get(input, { appId: "app_a" });
  expect(load.mock.calls[0][0].time).toEqual(input.time);
  await get(
    { ...input, time: { ...input.time, end: "2026-11-28T11:00:03.456Z" } },
    { appId: "app_a" },
  );
  expect(load).toHaveBeenCalledTimes(2);
});
