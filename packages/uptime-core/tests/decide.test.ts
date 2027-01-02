import { describe, expect, it } from 'vitest';

import { decideUptimeStatus, type RegionState } from '../src';

const now = new Date('2026-12-31T10:00:00Z');
const region = (name: string, overrides: Partial<RegionState> = {}): RegionState => ({
  region: name,
  consecutiveFailures: 0,
  consecutiveSuccesses: 3,
  lastCheckedAt: new Date(now.getTime() - 30_000),
  lastDurationMs: 120,
  ...overrides
});
const decide = (
  previous: Parameters<typeof decideUptimeStatus>[0]['previous'],
  regions: RegionState[],
  degradedAfterMs: number | null = null
) =>
  decideUptimeStatus({
    previous,
    regions,
    failuresToDown: 2,
    successesToUp: 2,
    degradedAfterMs,
    staleAfterMs: 180_000,
    now
  });

const failing = (name: string) => region(name, { consecutiveFailures: 2, consecutiveSuccesses: 0 });

describe('decideUptimeStatus', () => {
  it('goes down only when a majority of regions agree', () => {
    expect(decide('up', [failing('weur'), region('enam'), region('apac')])).toBe('up');
    expect(decide('up', [failing('weur'), failing('enam'), region('apac')])).toBe('down');
  });

  it('needs the full streak before going down', () => {
    const once = (name: string) =>
      region(name, { consecutiveFailures: 1, consecutiveSuccesses: 0 });
    expect(decide('up', [once('weur'), once('enam'), once('apac')])).toBe('up');
  });

  it('recovers once a majority succeed again', () => {
    expect(decide('down', [region('weur'), region('enam'), failing('apac')])).toBe('up');
    const justOnce = (name: string) => region(name, { consecutiveSuccesses: 1 });
    expect(decide('down', [justOnce('weur'), justOnce('enam'), failing('apac')])).toBe('down');
  });

  it('ignores stale regions, and keeps the status when every region is stale', () => {
    const stale = (name: string) => failing(name);
    const old = new Date(now.getTime() - 600_000);
    expect(
      decide('up', [
        { ...stale('weur'), lastCheckedAt: old },
        { ...stale('enam'), lastCheckedAt: old },
        region('apac')
      ])
    ).toBe('up');
    expect(decide('down', [{ ...region('weur'), lastCheckedAt: old }])).toBe('down');
  });

  it('works with a single region', () => {
    expect(decide('up', [failing('weur')])).toBe('down');
    expect(decide('down', [region('weur')])).toBe('up');
  });

  it('reports degraded when a majority of passing regions are slow', () => {
    const slow = (name: string) => region(name, { lastDurationMs: 2500 });
    expect(decide('up', [slow('weur'), slow('enam'), region('apac')], 1000)).toBe('degraded');
    expect(decide('up', [slow('weur'), region('enam'), region('apac')], 1000)).toBe('up');
  });

  it('marks a new monitor up on its first successes', () => {
    const first = (name: string) => region(name, { consecutiveSuccesses: 1 });
    expect(decide('pending', [first('weur')])).toBe('up');
  });
});
