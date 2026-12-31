import type { UptimeTarget } from "@repo/uptime-core";

/** How often each prober wakes. Monitor intervals are multiples of 30 s, so 15 s keeps lateness under half a step. */
const TICK_MS = 15_000;

/** A stable offset within the interval, so monitors spread out instead of all firing on the minute. */
const offsetFor = (id: string, periodMs: number) => {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % periodMs;
};

/**
 * The targets with a scheduled slot in (previousTickAt, now], each with that slot's time.
 * Stateless: a restarted prober needs only the time of its last tick, never a per-target schedule.
 * A slot missed by more than one period (the prober was down) is not made up.
 */
const dueTargets = (targets: UptimeTarget[], previousTickAt: number, now: number) =>
  targets.flatMap((target) => {
    const periodMs = target.intervalSeconds * 1000;
    const offset = offsetFor(target.id, periodMs);
    const slot = Math.floor((now - offset) / periodMs);
    const previousSlot = Math.floor((Math.max(previousTickAt, now - periodMs) - offset) / periodMs);
    return slot > previousSlot ? [{ target, scheduledAt: slot * periodMs + offset }] : [];
  });

/** Runs `work` over `items`, at most `limit` at a time. Workers queue fetches beyond six open
 * connections, and a queued fetch would count its wait as the target's response time. */
const runPooled = async <T, R>(items: T[], limit: number, work: (item: T) => Promise<R>) => {
  const results: R[] = new Array(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]!);
    }
  });
  await Promise.all(lanes);
  return results;
};

export { dueTargets, offsetFor, runPooled, TICK_MS };
