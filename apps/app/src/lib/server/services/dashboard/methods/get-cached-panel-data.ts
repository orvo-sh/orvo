import type { Logger } from "@repo/logger";
import type { MemoryCache } from "@repo/cache";
import { err } from "@repo/utils";
import { recordError } from "$lib/instrumentation";
import type { createGetPanelData } from "./get-panel-data";
import { dashboardPanelDataInputSchema } from "../schema";

const createGetCachedPanelData =
  ({
    getPanelData,
    cache,
    run,
    logger,
  }: {
    logger: Logger;
    getPanelData: ReturnType<typeof createGetPanelData>;
    cache?: MemoryCache<
      Awaited<ReturnType<ReturnType<typeof createGetPanelData>>>
    >;
    run: <T>(load: () => Promise<T>) => Promise<T>;
  }): ReturnType<typeof createGetPanelData> =>
  async (input, context) => {
    const validated = dashboardPanelDataInputSchema.safeParse(input);
    if (!validated.success) return err("Invalid panel query.");
    const { fresh, live, panel, ...time } = validated.data;
    // Execute exact bounds. Live views may reuse a nearby snapshot, but never
    // round the query itself and accidentally exclude newly ingested telemetry.
    const endAt =
      time.endAt ??
      (time.time?.kind === "range" ||
      (time.time?.kind === "preset" && time.time.preset === "today")
        ? undefined
        : new Date().toISOString());
    const cacheEndAt =
      time.time?.kind !== "range" && (live || !time.endAt)
        ? new Date(
            Math.floor(new Date(endAt ?? Date.now()).getTime() / 10_000) *
              10_000,
          ).toISOString()
        : endAt;
    const { id, title, x, y, w, h, text, gaugeMin, gaugeMax, ...signal } =
      panel;
    void [id, title, x, y, w, h, text, gaugeMin, gaugeMax];
    const key = JSON.stringify([
      context.appId,
      signal,
      { ...time, endAt: cacheEndAt },
    ]);
    try {
      // Operational snapshots must reflect incident/monitor changes immediately.
      if (
        !cache ||
        panel.visualization === "text" ||
        ["incidents", "heartbeats"].includes(panel.source)
      ) {
        return await run(() => getPanelData(validated.data, context));
      }
      return await cache.getOrLoad(
        key,
        () => run(() => getPanelData({ ...validated.data, endAt }, context)),
        {
          bypass: fresh,
          cacheWhen: (result) => result.success,
        },
      );
    } catch (error) {
      recordError(error);
      logger.error(
        "getPanelData: failed to schedule dashboard panel",
        error as Error,
      );
      return err("Failed to load panel data.");
    }
  };

export { createGetCachedPanelData };
