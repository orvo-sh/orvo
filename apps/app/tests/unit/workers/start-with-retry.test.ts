import { startWithRetry } from "$lib/server/workers/start-with-retry";
import { expect, test, vi } from "vitest";

test("worker startup keeps retrying with capped backoff until it succeeds", async () => {
  let attempts = 0;
  const start = vi.fn(async () => {
    attempts++;
    if (attempts < 6) throw new Error("connect ECONNREFUSED");
  });
  const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
  const onRetry = vi.fn();

  await startWithRetry({ start, onRetry, sleep });

  expect(start).toHaveBeenCalledTimes(6);
  expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([
    5_000, 10_000, 20_000, 40_000, 60_000,
  ]);
  expect(onRetry).toHaveBeenLastCalledWith(
    expect.objectContaining({ attempt: 5, delayMs: 60_000 }),
  );
});
