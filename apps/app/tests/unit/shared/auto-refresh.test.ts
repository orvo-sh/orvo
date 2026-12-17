import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("$app/environment", () => ({ browser: true }));

const { startAutoRefresh } = await import("$lib/browser/auto-refresh");

describe("startAutoRefresh", () => {
  let hidden = false;
  const documentEvents = new EventTarget();
  const windowEvents = new EventTarget();

  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    vi.stubGlobal(
      "document",
      Object.defineProperty(documentEvents, "hidden", {
        configurable: true,
        get: () => hidden,
      }),
    );
    vi.stubGlobal(
      "window",
      Object.assign(windowEvents, {
        setInterval: globalThis.setInterval,
      }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("never starts a refresh while the previous one is still running", async () => {
    let running = 0;
    let maxRunning = 0;
    let finishes: (() => void)[] = [];
    const stop = startAutoRefresh({
      intervalMs: 2_000,
      refresh: () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        return new Promise<void>((resolve) =>
          finishes.push(() => {
            running--;
            resolve();
          }),
        );
      },
    });

    // A slow response spans three intervals and a focus event.
    await vi.advanceTimersByTimeAsync(6_000);
    windowEvents.dispatchEvent(new Event("focus"));
    expect(finishes).toHaveLength(1);
    finishes[0]();
    finishes = [];
    await vi.advanceTimersByTimeAsync(2_000);
    expect(finishes).toHaveLength(1);
    expect(maxRunning).toBe(1);
    stop();
  });

  test("pauses while the tab is hidden and refreshes as soon as it is visible", async () => {
    const refresh = vi.fn();
    const stop = startAutoRefresh({ intervalMs: 2_000, refresh });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(refresh).toHaveBeenCalledTimes(1);

    hidden = true;
    documentEvents.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(refresh).toHaveBeenCalledTimes(1);

    hidden = false;
    documentEvents.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(2);

    stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
