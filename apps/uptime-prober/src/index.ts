import { DurableObject } from 'cloudflare:workers';
import { createWorkerLogger, uptimeRegions, type UptimeRegion } from '@repo/uptime-core';

import { ingestClient } from './ingest';
import { TICK_MS } from './schedule';
import { runTick, type ProberStore, type TargetsCache } from './tick';

type Env = {
  PROBER: DurableObjectNamespace<Prober>;
  PROBER_REGIONS: string;
  INGEST_URL: string;
  PROBER_TOKEN: string;
  PROBER_VERSION: string;
};

const isRegion = (value: string): value is UptimeRegion =>
  (uptimeRegions as readonly string[]).includes(value);

const configuredRegions = (env: Env) =>
  env.PROBER_REGIONS.split(',')
    .map((region) => region.trim())
    .filter(isRegion);

/**
 * One prober per region. It is created with that region's location hint, so it stays in that
 * part of the world, and wakes itself every TICK_MS with an alarm. Its storage keeps the last
 * target list (so it keeps checking while Orvo is down) and the results ingest has not taken yet.
 */
class Prober extends DurableObject<Env> {
  private store: ProberStore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec(
      'CREATE TABLE IF NOT EXISTS pending (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, created_at INTEGER NOT NULL)'
    );
    const storage = ctx.storage;
    this.store = {
      readTargets: async () => (await storage.get<TargetsCache>('targets')) ?? null,
      writeTargets: (cache) => storage.put('targets', cache),
      readNumber: async (key) => (await storage.get<number>(key)) ?? null,
      writeNumber: (key, value) => storage.put(key, value),
      readText: async (key) => (await storage.get<string>(key)) ?? null,
      writeText: (key, value) => storage.put(key, value),
      enqueue: (body, at) => {
        sql.exec('INSERT INTO pending (body, created_at) VALUES (?, ?)', body, at);
      },
      oldest: (limit) =>
        sql
          .exec<{
            id: number;
            body: string;
          }>('SELECT id, body FROM pending ORDER BY id LIMIT ?', limit)
          .toArray(),
      remove: (id) => {
        sql.exec('DELETE FROM pending WHERE id = ?', id);
      },
      pendingCount: () => sql.exec<{ n: number }>('SELECT count(*) AS n FROM pending').one().n,
      trim: (keep) => {
        const over = sql.exec<{ n: number }>('SELECT count(*) AS n FROM pending').one().n - keep;
        if (over <= 0) return 0;
        sql.exec(
          'DELETE FROM pending WHERE id IN (SELECT id FROM pending ORDER BY id LIMIT ?)',
          over
        );
        return over;
      }
    };
  }

  /** Records this object's region and starts its loop if it is not running. Safe to call often. */
  async ensureAlarm(region: UptimeRegion) {
    if ((await this.ctx.storage.get<string>('region')) !== region) {
      await this.ctx.storage.put('region', region);
    }
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + 1000);
    }
  }

  async alarm() {
    const scheduledAt = Date.now();
    // Re-arm first: a tick that throws or overruns must never end the loop.
    await this.ctx.storage.setAlarm(scheduledAt + TICK_MS);

    const region = await this.ctx.storage.get<string>('region');
    if (!region || !isRegion(region)) {
      this.log().error('uptime-prober: alarm without a region', {
        'durable_object.id': this.ctx.id.toString()
      });
      return;
    }

    const summary = await runTick({
      region,
      proberVersion: this.env.PROBER_VERSION,
      store: this.store,
      ingest: ingestClient({
        ingestUrl: this.env.INGEST_URL,
        token: this.env.PROBER_TOKEN,
        log: this.log(region)
      }),
      scheduledAt
    });

    // Dropped results are lost for good; an unreachable ingest only delays them.
    const level =
      summary.dropped > 0
        ? 'error'
        : summary.ingest === 'unreachable' || summary.targetsSource === 'none'
          ? 'warn'
          : 'info';
    this.log(region)[level]('uptime-prober: tick', summary);
  }

  private log(region?: string) {
    return createWorkerLogger({
      service: 'uptime-prober',
      version: this.env.PROBER_VERSION,
      'cloud.region': region ?? null
    });
  }
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      Promise.all(
        configuredRegions(env).map((region) =>
          env.PROBER.get(env.PROBER.idFromName(region), { locationHint: region }).ensureAlarm(
            region
          )
        )
      )
    );
  },

  async fetch(request) {
    return new URL(request.url).pathname === '/health'
      ? Response.json({ ok: true })
      : new Response('Not found', { status: 404 });
  }
} satisfies ExportedHandler<Env>;

export { Prober };
