import { MemoryCache, createConcurrencyLimiter } from "@repo/cache";
import { afterEach, expect, test, vi } from "vitest";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
afterEach(() => vi.useRealTimers());

test("deduplicates in-flight work, caches false, and expires from completion", async () => {
  vi.useFakeTimers();
  const cache = new MemoryCache<boolean>({ ttlMs: 100, maxEntries: 2 });
  const pending = deferred<boolean>();
  const load = vi.fn(() => pending.promise);
  const first = cache.getOrLoad("a", load);
  expect(cache.getOrLoad("a", load)).toBe(first);
  await vi.advanceTimersByTimeAsync(200);
  pending.resolve(false);
  expect(await first).toBe(false);
  await vi.advanceTimersByTimeAsync(99);
  expect(await cache.getOrLoad("a", load)).toBe(false);
  expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await cache.getOrLoad("a", load);
  expect(load).toHaveBeenCalledTimes(2);
});

test("evicts least recently used entries and oversized values", async () => {
  const cache = new MemoryCache<string>({
    ttlMs: 1000,
    maxEntries: 2,
    maxSize: 4,
    sizeOf: (value) => value.length,
  });
  await cache.getOrLoad("a", async () => "aa");
  await cache.getOrLoad("b", async () => "bb");
  await cache.getOrLoad("a", async () => "wrong");
  await cache.getOrLoad("c", async () => "cc");
  const load = vi.fn(async () => "bb");
  await cache.getOrLoad("b", load);
  expect(load).toHaveBeenCalledOnce();
  const large = vi.fn(async () => "oversized");
  await cache.getOrLoad("large", large);
  await cache.getOrLoad("large", large);
  expect(large).toHaveBeenCalledTimes(2);
});

test("does not retain rejections or unsuccessful results", async () => {
  const cache = new MemoryCache<boolean>({ ttlMs: 1000, maxEntries: 2 });
  await expect(
    cache.getOrLoad("a", async () => {
      throw new Error("offline");
    }),
  ).rejects.toThrow("offline");
  expect(await cache.getOrLoad("a", async () => true)).toBe(true);
  const load = vi.fn(async () => false);
  await cache.getOrLoad("b", load, { cacheWhen: Boolean });
  await cache.getOrLoad("b", load, { cacheWhen: Boolean });
  expect(load).toHaveBeenCalledTimes(2);
});

test.each(["delete", "clear", "bypass"] as const)(
  "%s prevents an old load from overwriting new data",
  async (action) => {
    const cache = new MemoryCache<number>({ ttlMs: 1000, maxEntries: 2 });
    const old = deferred<number>();
    const first = cache.getOrLoad("a", () => old.promise);
    if (action === "delete") cache.delete("a");
    if (action === "clear") cache.clear();
    expect(
      await cache.getOrLoad("a", async () => 2, {
        bypass: action === "bypass",
      }),
    ).toBe(2);
    old.resolve(1);
    expect(await first).toBe(1);
    expect(await cache.getOrLoad("a", async () => 3)).toBe(2);
  },
);

test("limits active and queued work and releases capacity after failures", async () => {
  const run = createConcurrencyLimiter({ concurrency: 1, maxQueued: 1 });
  const first = deferred<number>();
  const waiting = vi.fn(async () => 2);
  const one = run(() => first.promise);
  const two = run(waiting);
  await expect(run(async () => 3)).rejects.toThrow("queue is full");
  expect(waiting).not.toHaveBeenCalled();
  first.reject(new Error("failed"));
  await expect(one).rejects.toThrow("failed");
  expect(await two).toBe(2);
  expect(await run(async () => 4)).toBe(4);
});
