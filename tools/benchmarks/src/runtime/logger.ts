import type { Logger } from '@repo/logger';

const noop = () => {};

const createBenchmarkLogger = (verbose = false): Logger => {
  const logger = {
    debug: noop,
    info: noop,
    warn: (message: string, data?: unknown) => {
      if (verbose) console.warn(`[bench] ${message}`, data ?? '');
    },
    error: (message: string, error?: unknown) => {
      if (verbose) console.error(`[bench] ${message}`, error ?? '');
    },
    child: () => logger
  };
  return logger as unknown as Logger;
};

export { createBenchmarkLogger };
