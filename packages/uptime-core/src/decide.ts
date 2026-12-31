type UptimeStatus = "pending" | "up" | "degraded" | "down";

type RegionState = {
  region: string;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  lastCheckedAt: Date | null;
  lastDurationMs: number | null;
};

/**
 * A monitor's status from its regions' latest streaks. Regions that have not reported within
 * `staleAfterMs` are left out, so a stopped prober never turns a monitor down (or up).
 *
 * - down: a majority of reporting regions have failed `failuresToDown` times in a row
 * - up: a majority have succeeded `successesToUp` times in a row; degraded when, among those,
 *   a majority answered slower than `degradedAfterMs`
 * - otherwise the status stays as it was: one region flapping changes nothing
 */
const decideUptimeStatus = (input: {
  previous: UptimeStatus;
  regions: RegionState[];
  failuresToDown: number;
  successesToUp: number;
  degradedAfterMs: number | null;
  staleAfterMs: number;
  now: Date;
}): UptimeStatus => {
  const fresh = input.regions.filter(
    (region) =>
      region.lastCheckedAt !== null &&
      input.now.getTime() - region.lastCheckedAt.getTime() <= input.staleAfterMs,
  );
  if (fresh.length === 0) return input.previous;

  const majority = Math.floor(fresh.length / 2) + 1;
  const failing = fresh.filter((region) => region.consecutiveFailures >= input.failuresToDown);
  if (failing.length >= majority) return "down";

  const passing = fresh.filter((region) => region.consecutiveSuccesses >= input.successesToUp);
  if (passing.length >= majority) {
    const threshold = input.degradedAfterMs;
    const slow =
      threshold === null
        ? 0
        : passing.filter((region) => (region.lastDurationMs ?? 0) > threshold).length;
    return slow >= majority ? "degraded" : "up";
  }

  // Not enough agreement either way. A new monitor's first successes still count as up.
  if (input.previous === "pending" && fresh.every((region) => region.consecutiveSuccesses > 0)) {
    return "up";
  }
  return input.previous;
};

export { decideUptimeStatus };
export type { RegionState, UptimeStatus };
