# @repo/cache

Process-local caching and bounded async work for server infrastructure. Create instances once in the composition root and inject them into request-scoped services.

`MemoryCache<T>` requires `ttlMs` and `maxEntries`. For variable-sized values, also provide `maxSize` and `sizeOf`. Concurrent loads for the same key share a promise. Rejected loads are removed; `cacheWhen` can reject unsuccessful result values. TTL starts when a load completes. Entries are evicted in least-recently-used order and expired entries are removed on subsequent access.

`getOrLoad(key, load, { bypass: true })` replaces any existing entry. `delete(key)` and `clear()` invalidate pending loads too: their callers still receive the result, but the old load cannot repopulate the cache. Cached values are shared and must be treated as immutable. Size limits measure the supplied weight, not total JavaScript heap usage.

`createConcurrencyLimiter({ concurrency, maxQueued })` returns a function that schedules async work. Excess waiting work rejects rather than building an unlimited queue.

Each process has independent state. Never use a result cache to bypass authorization, and include tenant identity in keys for tenant data. This package does not synchronize replicas or provide distributed invalidation.
