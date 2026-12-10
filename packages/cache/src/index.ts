/** Process-local LRU cache. Values are shared; callers must treat them as immutable. */
class MemoryCache<T> {
  private entries = new Map<
    string,
    {
      promise: Promise<T>;
      expiresAt: number;
      size: number;
    }
  >();
  private size = 0;

  constructor(
    private options: {
      ttlMs: number;
      maxEntries: number;
      maxSize?: number;
      sizeOf?: (value: T) => number;
    }
  ) {
    if (
      !(options.ttlMs > 0) ||
      !(options.maxEntries > 0) ||
      (options.maxSize !== undefined && !(options.maxSize > 0))
    ) {
      throw new Error('Cache limits must be positive.');
    }
  }

  delete = (key: string) => {
    const entry = this.entries.get(key);
    if (entry) this.size -= entry.size;
    this.entries.delete(key);
  };

  deletePrefix = (prefix: string) => {
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.delete(key);
    }
  };

  clear = () => {
    this.entries.clear();
    this.size = 0;
  };

  getOrLoad = (
    key: string,
    load: () => Promise<T>,
    options?: {
      bypass?: boolean;
      cacheWhen?: (value: T) => boolean;
    }
  ): Promise<T> => {
    const now = Date.now();
    // Opportunistic cleanup avoids timers keeping processes alive or retaining expired values.
    for (const [entryKey, entry] of this.entries) {
      if (entry.expiresAt <= now) this.delete(entryKey);
    }
    const cached = this.entries.get(key);
    if (cached && !options?.bypass) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.promise;
    }
    this.delete(key);
    const entry = { promise: undefined as unknown as Promise<T>, expiresAt: Infinity, size: 0 };
    entry.promise = Promise.resolve()
      .then(load)
      .then((value) => {
        // Eviction/invalidation or a forced refresh may have replaced this load.
        if (this.entries.get(key) !== entry) return value;
        if (options?.cacheWhen && !options.cacheWhen(value)) {
          this.delete(key);
          return value;
        }
        entry.size = this.options.sizeOf?.(value) ?? 1;
        entry.expiresAt = Date.now() + this.options.ttlMs;
        this.size += entry.size;
        this.trim();
        return value;
      })
      .catch((error) => {
        if (this.entries.get(key) === entry) this.delete(key);
        throw error;
      });
    this.entries.set(key, entry);
    this.trim();
    return entry.promise;
  };

  private trim = () => {
    while (
      this.entries.size > this.options.maxEntries ||
      this.size > (this.options.maxSize ?? Infinity)
    ) {
      this.delete(this.entries.keys().next().value!);
    }
  };
}

/** Bound active work and waiting work independently of client-side scheduling. */
const createConcurrencyLimiter = ({
  concurrency,
  maxQueued
}: {
  concurrency: number;
  maxQueued: number;
}) => {
  if (
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    !Number.isInteger(maxQueued) ||
    maxQueued < 0
  )
    throw new Error('Invalid concurrency limits.');
  let active = 0;
  const queue: (() => void)[] = [];
  return <T>(run: () => Promise<T>): Promise<T> =>
    new Promise((resolve, reject) => {
      const start = () => {
        active++;
        void Promise.resolve()
          .then(run)
          .then(resolve, reject)
          .finally(() => {
            active--;
            queue.shift()?.();
          });
      };
      if (active < concurrency) start();
      else if (queue.length < maxQueued) queue.push(start);
      else reject(new Error('Concurrency queue is full.'));
    });
};

export { MemoryCache, createConcurrencyLimiter };
