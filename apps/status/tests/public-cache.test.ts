import { describe, expect, it } from 'vitest';

import { createStore } from '../src/lib/server/store';
import { handle } from '../src/hooks.server';

describe('status page publication visibility', () => {
  it('sees a first publish immediately after a miss and revalidates an unpublished route', async () => {
    const documents = new Map<string, string>();
    const key = `slugs/cache-${crypto.randomUUID()}.json`;
    let offline = false;
    const store = await createStore({
      env: {
        STATUS_BUCKET: {
          get: async (name: string) => {
            if (offline) throw new Error('Storage unavailable');
            const body = documents.get(name);
            return body === undefined ? null : { text: async () => body };
          }
        }
      }
    } as unknown as App.Platform);
    expect(await store.read(key)).toEqual({ body: null, stale: false });
    documents.set(key, JSON.stringify({ state: 'active', pageId: 'page' }));
    expect((await store.read(key)).body).toContain('"active"');
    documents.set(key, JSON.stringify({ state: 'removed' }));
    expect((await store.read(key, { revalidate: true })).body).toContain('"removed"');
    documents.set(key, JSON.stringify({ state: 'active', pageId: 'page' }));
    expect((await store.read(key, { revalidate: true })).body).toContain('"active"');
    offline = true;
    expect(await store.read(key, { revalidate: true })).toEqual({
      body: documents.get(key),
      stale: true
    });
  });

  it.each([404, 503])('does not let a cached HTTP %i hide a later publication', async (status) => {
    const response = await handle({
      event: {},
      resolve: async () =>
        new Response('Unavailable', {
          status,
          headers: { 'cache-control': 'public, max-age=30' }
        })
    } as unknown as Parameters<typeof handle>[0]);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
