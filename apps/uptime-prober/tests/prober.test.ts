import { describe, expect, it } from 'vitest';
import type { UptimeCheckResult, UptimeTarget } from '@repo/uptime-core';

import type { IngestClient, PostAnswer, TargetsAnswer } from '../src/ingest';
import { dueTargets, offsetFor, runPooled, TICK_MS } from '../src/schedule';
import { MAX_PENDING, runTick, type ProberStore, type TargetsCache } from '../src/tick';

const target = (id: string, intervalSeconds = 60): UptimeTarget => ({
  id,
  revision: 1,
  intervalSeconds,
  timeoutMs: 5000,
  request: { method: 'GET', url: `https://example.com/${id}`, followRedirects: true },
  expect: { status: ['200-299'], keyword: null }
});

const memoryStore = () => {
  const values = new Map<string, unknown>();
  let pending: { id: number; body: string }[] = [];
  let nextId = 1;
  const store: ProberStore = {
    readTargets: async () => (values.get('targets') as TargetsCache) ?? null,
    writeTargets: async (cache) => void values.set('targets', cache),
    readNumber: async (key) => (values.get(key) as number) ?? null,
    writeNumber: async (key, value) => void values.set(key, value),
    readText: async (key) => (values.get(key) as string) ?? null,
    writeText: async (key, value) => void values.set(key, value),
    enqueue: (body) => void pending.push({ id: nextId++, body }),
    oldest: (limit) => pending.slice(0, limit),
    remove: (id) => void (pending = pending.filter((item) => item.id !== id)),
    pendingCount: () => pending.length,
    trim: (keep) => {
      const over = Math.max(0, pending.length - keep);
      pending = pending.slice(over);
      return over;
    }
  };
  return { store, values, pending: () => pending };
};

const fakeIngest = (answers: { targets?: TargetsAnswer; post?: PostAnswer } = {}) => {
  const posted: string[] = [];
  let targetCalls = 0;
  const client: IngestClient = {
    getTargets: async () => {
      targetCalls += 1;
      return answers.targets ?? { kind: 'unchanged' };
    },
    postResults: async (body) => {
      posted.push(body);
      return answers.post ?? 'accepted';
    }
  };
  return { client, posted, targetCalls: () => targetCalls };
};

const passing = async (t: UptimeTarget, scheduledAt: number): Promise<UptimeCheckResult> => ({
  monitorId: t.id,
  revision: t.revision,
  scheduledAt: new Date(scheduledAt).toISOString(),
  startedAt: new Date(scheduledAt).toISOString(),
  ok: true,
  statusCode: 200,
  durationMs: 100,
  error: null,
  attempts: 1,
  redirects: 0,
  bytes: 2
});

const traceFetch = (async () => new Response('fl=1\ncolo=FRA\nip=1.2.3.4\n')) as typeof fetch;

describe('dueTargets', () => {
  it('runs each target exactly once per interval across consecutive ticks', () => {
    const targets = [target('a'), target('b'), target('c', 300)];
    const start = Date.parse('2026-12-31T10:00:00Z');
    const runs = new Map<string, number>();
    for (let tick = start; tick < start + 600_000; tick += TICK_MS) {
      for (const { target: due } of dueTargets(targets, tick - TICK_MS, tick)) {
        runs.set(due.id, (runs.get(due.id) ?? 0) + 1);
      }
    }
    expect(runs.get('a')).toBe(10);
    expect(runs.get('b')).toBe(10);
    expect(runs.get('c')).toBe(2);
  });

  it('does not make up slots missed during a long gap', () => {
    const start = Date.parse('2026-12-31T10:00:00Z');
    expect(dueTargets([target('a')], start - 3_600_000, start).length).toBeLessThanOrEqual(1);
  });

  it('spreads monitors across the interval', () => {
    const offsets = new Set(
      Array.from({ length: 50 }, (_, index) =>
        Math.floor(offsetFor(`upm_${index}`, 60_000) / 15_000)
      )
    );
    expect(offsets.size).toBeGreaterThan(1);
  });
});

describe('runPooled', () => {
  it('never runs more than the limit at once, and keeps order', async () => {
    let active = 0;
    let peak = 0;
    const results = await runPooled([1, 2, 3, 4, 5, 6, 7, 8, 9], 3, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return value * 2;
    });
    expect(peak).toBe(3);
    expect(results).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18]);
  });
});

describe('runTick', () => {
  const now = Date.parse('2026-12-31T10:00:00Z');

  it('fetches targets, runs the due ones, and sends one batch with region, colo and version', async () => {
    const { store } = memoryStore();
    const ingest = fakeIngest({
      targets: { kind: 'changed', etag: '"v1"', targets: [target('a', 30), target('b', 30)] }
    });
    await store.writeNumber('lastTickAt', now - 30_000);

    const summary = await runTick({
      region: 'weur',
      proberVersion: 'abc123',
      store,
      ingest: ingest.client,
      scheduledAt: now,
      now: () => now,
      fetch: traceFetch,
      check: passing
    });

    expect(summary).toMatchObject({
      region: 'weur',
      colo: 'FRA',
      targets: 2,
      targetsSource: 'fresh',
      checks: 2,
      failed: 0,
      sent: 1,
      pending: 0,
      ingest: 'ok'
    });
    const batch = JSON.parse(ingest.posted[0]!);
    expect(batch).toMatchObject({ region: 'weur', colo: 'FRA', proberVersion: 'abc123' });
    expect(batch.results.map((result: UptimeCheckResult) => result.monitorId).sort()).toEqual([
      'a',
      'b'
    ]);
  });

  it('keeps checking from the cached list and queues results while ingest is down', async () => {
    const { store, pending } = memoryStore();
    await store.writeTargets({
      etag: '"v1"',
      targets: [target('a', 30)],
      refreshedAt: now - 60_000
    });
    await store.writeNumber('lastTickAt', now - 30_000);
    const ingest = fakeIngest({ targets: { kind: 'failed', status: null }, post: 'retry' });

    const summary = await runTick({
      region: 'enam',
      proberVersion: 'v',
      store,
      ingest: ingest.client,
      scheduledAt: now,
      now: () => now,
      fetch: traceFetch,
      check: passing
    });

    expect(summary).toMatchObject({
      targetsSource: 'cached',
      checks: 1,
      sent: 0,
      pending: 1,
      ingest: 'unreachable'
    });
    expect(pending()).toHaveLength(1);
  });

  it('drains queued batches oldest first once ingest is back', async () => {
    const { store } = memoryStore();
    store.enqueue('old-1', now - 2000);
    store.enqueue('old-2', now - 1000);
    const ingest = fakeIngest();

    const summary = await runTick({
      region: 'apac',
      proberVersion: 'v',
      store,
      ingest: ingest.client,
      scheduledAt: now,
      now: () => now,
      fetch: traceFetch,
      check: passing
    });

    expect(ingest.posted.slice(0, 2)).toEqual(['old-1', 'old-2']);
    expect(summary).toMatchObject({ sent: 2, pending: 0 });
  });

  it('drops a batch ingest rejects, so one bad batch cannot block the queue', async () => {
    const { store } = memoryStore();
    store.enqueue('bad', now);
    const summary = await runTick({
      region: 'weur',
      proberVersion: 'v',
      store,
      ingest: fakeIngest({ post: 'rejected' }).client,
      scheduledAt: now,
      now: () => now,
      fetch: traceFetch,
      check: passing
    });
    expect(summary).toMatchObject({ sent: 0, pending: 0, ingest: 'ok' });
  });

  it('does not ask ingest for targets again within the refresh window', async () => {
    const { store } = memoryStore();
    await store.writeTargets({ etag: '"v1"', targets: [], refreshedAt: now - 5000 });
    const ingest = fakeIngest();
    await runTick({
      region: 'weur',
      proberVersion: 'v',
      store,
      ingest: ingest.client,
      scheduledAt: now,
      now: () => now,
      fetch: traceFetch,
      check: passing
    });
    expect(ingest.targetCalls()).toBe(0);
  });

  it('caps the queue so a long outage cannot grow storage without bound', async () => {
    const { store } = memoryStore();
    for (let index = 0; index < MAX_PENDING + 5; index += 1) store.enqueue(`b${index}`, now);
    const summary = await runTick({
      region: 'weur',
      proberVersion: 'v',
      store,
      ingest: fakeIngest({ post: 'retry' }).client,
      scheduledAt: now,
      now: () => now,
      fetch: traceFetch,
      check: passing
    });
    expect(summary.dropped).toBe(5);
    expect(summary.pending).toBe(MAX_PENDING);
  });
});
