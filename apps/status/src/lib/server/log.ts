import { env } from '$env/dynamic/private';
import { createWorkerLogger } from '@repo/uptime-core';

/** Structured logs for the status Worker; exported over OTLP with the Worker's observability settings. */
const statusLog = (platform: App.Platform | undefined) =>
  createWorkerLogger({
    service: 'orvo-status',
    version: platform?.env?.STATUS_VERSION ?? env.STATUS_VERSION ?? 'dev'
  });

export { statusLog };
