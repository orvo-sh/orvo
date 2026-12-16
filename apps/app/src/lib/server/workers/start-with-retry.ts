// Keep retrying a failed startup (for example, Postgres unavailable at boot) instead of
// caching the failure, backing off from 5s to at most 60s between attempts.
const startWithRetry = async ({
  start,
  onRetry,
  sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
}: {
  start: () => Promise<void>;
  onRetry: (failure: {
    attempt: number;
    delayMs: number;
    error: unknown;
  }) => Promise<void> | void;
  sleep?: (ms: number) => Promise<unknown>;
}) => {
  for (let attempt = 1; ; attempt++) {
    try {
      await start();
      return;
    } catch (error) {
      const delayMs = Math.min(60_000, 5_000 * 2 ** (attempt - 1));
      await onRetry({ attempt, delayMs, error });
      await sleep(delayMs);
    }
  }
};

export { startWithRetry };
