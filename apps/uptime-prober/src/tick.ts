import {
  runCheck,
  type UptimeCheckResult,
  type UptimeRegion,
  type UptimeResultsBatch,
  type UptimeTarget
} from '@repo/uptime-core';

import type { IngestClient } from './ingest';
import { dueTargets, runPooled, TICK_MS } from './schedule';

/** Re-ask ingest for targets at most this often; a 304 makes it cheap. */
const TARGETS_REFRESH_MS = 30_000;
/** Six open connections per invocation is the Workers limit; more would queue and skew timings. */
const CHECK_CONCURRENCY = 6;
/** Batches sent per tick, oldest first, so a long outage drains over a few minutes. */
const FLUSH_PER_TICK = 20;
/** About a week of batches at one per tick; older ones are dropped. */
const MAX_PENDING = 40_000;
const COLO_REFRESH_MS = 24 * 60 * 60 * 1000;

type TargetsCache = { etag: string | null; targets: UptimeTarget[]; refreshedAt: number };

type ProberStore = {
  readTargets: () => Promise<TargetsCache | null>;
  writeTargets: (cache: TargetsCache) => Promise<void>;
  readNumber: (key: string) => Promise<number | null>;
  writeNumber: (key: string, value: number) => Promise<void>;
  readText: (key: string) => Promise<string | null>;
  writeText: (key: string, value: string) => Promise<void>;
  enqueue: (body: string, at: number) => void;
  oldest: (limit: number) => { id: number; body: string }[];
  remove: (id: number) => void;
  pendingCount: () => number;
  trim: (keep: number) => number;
};

type TickSummary = {
  region: UptimeRegion;
  colo: string;
  proberVersion: string;
  targets: number;
  targetsSource: 'fresh' | 'unchanged' | 'cached' | 'none';
  checks: number;
  failed: number;
  durationMs: number;
  lagMs: number;
  sent: number;
  dropped: number;
  pending: number;
  ingest: 'ok' | 'unreachable' | 'idle';
};

/** The data center this object runs in, e.g. `FRA`, from Cloudflare's trace endpoint; cached for a day. */
const resolveColo = async (store: ProberStore, now: number, send: typeof fetch) => {
  const cached = await store.readText('colo');
  const checkedAt = (await store.readNumber('coloCheckedAt')) ?? 0;
  if (cached && now - checkedAt < COLO_REFRESH_MS) return cached;
  try {
    const response = await send('https://cloudflare.com/cdn-cgi/trace', {
      signal: AbortSignal.timeout(5000)
    });
    const colo = /^colo=([A-Z0-9]+)$/mu.exec(await response.text())?.[1];
    if (colo) {
      await store.writeText('colo', colo);
      await store.writeNumber('coloCheckedAt', now);
      return colo;
    }
  } catch {
    // Keep the last known colo; a result without one is still a good result.
  }
  return cached ?? 'unknown';
};

/**
 * One prober tick: refresh targets, run what is due, queue the results, then send queued
 * batches oldest first. Results are queued before they are sent, so an ingest outage loses nothing.
 */
const runTick = async (deps: {
  region: UptimeRegion;
  proberVersion: string;
  store: ProberStore;
  ingest: IngestClient;
  scheduledAt: number;
  now?: () => number;
  fetch?: typeof fetch;
  check?: (target: UptimeTarget, scheduledAt: number) => Promise<UptimeCheckResult>;
}): Promise<TickSummary> => {
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const send = deps.fetch ?? fetch;
  const check =
    deps.check ?? ((target, scheduledAt) => runCheck(target, { scheduledAt, fetch: send, now }));

  let cache = await deps.store.readTargets();
  let targetsSource: TickSummary['targetsSource'] = cache ? 'cached' : 'none';
  if (!cache || startedAt - cache.refreshedAt >= TARGETS_REFRESH_MS) {
    const answer = await deps.ingest.getTargets(cache?.etag ?? null);
    if (answer.kind === 'changed') {
      cache = { etag: answer.etag, targets: answer.targets, refreshedAt: startedAt };
      await deps.store.writeTargets(cache);
      targetsSource = 'fresh';
    } else if (answer.kind === 'unchanged' && cache) {
      cache = { ...cache, refreshedAt: startedAt };
      await deps.store.writeTargets(cache);
      targetsSource = 'unchanged';
    }
  }

  const colo = await resolveColo(deps.store, startedAt, send);
  const previousTickAt = (await deps.store.readNumber('lastTickAt')) ?? startedAt - TICK_MS;
  const due = dueTargets(cache?.targets ?? [], previousTickAt, startedAt);
  const results = await runPooled(due, CHECK_CONCURRENCY, ({ target, scheduledAt }) =>
    check(target, scheduledAt)
  );
  await deps.store.writeNumber('lastTickAt', startedAt);

  if (results.length > 0) {
    const batch: UptimeResultsBatch = {
      region: deps.region,
      colo,
      proberVersion: deps.proberVersion,
      results
    };
    deps.store.enqueue(JSON.stringify(batch), startedAt);
  }

  let sent = 0;
  let ingest: TickSummary['ingest'] = 'idle';
  for (const queued of deps.store.oldest(FLUSH_PER_TICK)) {
    const answer = await deps.ingest.postResults(queued.body);
    if (answer === 'retry') {
      ingest = 'unreachable';
      break;
    }
    deps.store.remove(queued.id);
    ingest = 'ok';
    if (answer === 'accepted') sent += 1;
  }
  const dropped = deps.store.trim(MAX_PENDING);

  return {
    region: deps.region,
    colo,
    proberVersion: deps.proberVersion,
    targets: cache?.targets.length ?? 0,
    targetsSource,
    checks: results.length,
    failed: results.filter((result) => !result.ok).length,
    durationMs: Math.max(0, now() - startedAt),
    lagMs: Math.max(0, startedAt - deps.scheduledAt),
    sent,
    dropped,
    pending: deps.store.pendingCount(),
    ingest
  };
};

export { MAX_PENDING, resolveColo, runTick, TARGETS_REFRESH_MS };
export type { ProberStore, TargetsCache, TickSummary };
