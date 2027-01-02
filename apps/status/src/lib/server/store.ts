import { env } from '$env/dynamic/private';
import { errorAttributes } from '@repo/uptime-core';

import { statusLog } from './log';

/**
 * Reads status documents with three layers, so an Orvo or R2 outage can't take a page down:
 * a fresh cached copy (30 s), then the bucket, then a cached copy of any age up to 7 days.
 * On Cloudflare the cache is the data center's Cache API; on Node it is process memory.
 */

const FRESH_SECONDS = 30;
const STALE_SECONDS = 7 * 24 * 3600;
const CACHE_ORIGIN = 'https://status-cache.invalid';

type Platform = App.Platform | undefined;

interface Bucket {
  get(key: string): Promise<string | null>;
}

const r2Bucket = (bucket: R2Bucket): Bucket => ({
  async get(key) {
    const object = await bucket.get(key);
    return object ? object.text() : null;
  }
});

let nodeBucket: Promise<Bucket | null> | undefined;
/** Node only: the S3 client is loaded lazily so the Worker bundle never carries it. */
const s3Bucket = (): Promise<Bucket | null> =>
  (nodeBucket ??= (async () => {
    const bucket = env.STATUS_PAGES_BUCKET;
    if (!bucket || !env.S3_ENDPOINT || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY)
      return null;
    const { Storage } = await import('@repo/storage');
    const storage = new Storage({
      bucket,
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION || 'auto',
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY
    });
    return { get: (key: string) => storage.getText(key) };
  })());

type Cached = { body: string | null; storedAt: number };
const memory = new Map<string, Cached>();

interface CacheLayer {
  get(key: string, maxAgeSeconds: number): Promise<Cached | null>;
  put(key: string, value: Cached): void;
}

const edgeCache = (cache: Cache, waitUntil: (promise: Promise<unknown>) => void): CacheLayer => ({
  async get(key, maxAgeSeconds) {
    const response = await cache.match(`${CACHE_ORIGIN}/${key}`);
    if (!response) return null;
    const storedAt = Number(response.headers.get('x-stored-at'));
    if (!Number.isFinite(storedAt) || Date.now() - storedAt > maxAgeSeconds * 1000) return null;
    const missing = response.headers.get('x-missing') === '1';
    return { body: missing ? null : await response.text(), storedAt };
  },
  put(key, value) {
    waitUntil(
      cache.put(
        `${CACHE_ORIGIN}/${key}`,
        new Response(value.body ?? '', {
          headers: {
            'cache-control': `public, max-age=${STALE_SECONDS}`,
            'x-stored-at': String(value.storedAt),
            'x-missing': value.body === null ? '1' : '0'
          }
        })
      )
    );
  }
});

const memoryCache: CacheLayer = {
  async get(key, maxAgeSeconds) {
    const value = memory.get(key);
    return value && Date.now() - value.storedAt <= maxAgeSeconds * 1000 ? value : null;
  },
  put(key, value) {
    if (memory.size > 5000) memory.clear();
    memory.set(key, value);
  }
};

const createStore = async (platform: Platform) => {
  const bucket = platform?.env?.STATUS_BUCKET
    ? r2Bucket(platform.env.STATUS_BUCKET)
    : await s3Bucket();
  const edge = platform?.caches?.default;
  const waitUntil = platform?.context?.waitUntil.bind(platform.context) ?? (() => {});
  const cache = edge ? edgeCache(edge, waitUntil) : memoryCache;
  const log = statusLog(platform);

  return {
    configured: bucket !== null,
    /** The document's text, null when it doesn't exist; throws only when nothing at all is available. */
    async read(
      key: string,
      options: { revalidate?: boolean } = {}
    ): Promise<{ body: string | null; stale: boolean }> {
      const fresh = options.revalidate
        ? null
        : await cache.get(key, FRESH_SECONDS).catch(() => null);
      if (fresh?.body) return { body: fresh.body, stale: false };
      if (!bucket) throw new Error('No status bucket configured');
      try {
        const body = await bucket.get(key);
        // A visitor may open a new address before its first publish. Never retain
        // that miss: the next request must see a snapshot that has just arrived.
        if (body !== null) cache.put(key, { body, storedAt: Date.now() });
        return { body, stale: false };
      } catch (error) {
        const old = await cache.get(key, STALE_SECONDS).catch(() => null);
        if (old) {
          log.warn('status: bucket unreachable, serving a cached copy', {
            key,
            'cache.age_ms': Date.now() - old.storedAt,
            ...errorAttributes(error)
          });
          return { body: old.body, stale: true };
        }
        log.error('status: bucket unreachable and nothing cached', {
          key,
          ...errorAttributes(error)
        });
        throw error;
      }
    }
  };
};

export { createStore };
