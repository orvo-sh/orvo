/**
 * Structured logs for Orvo's Cloudflare Workers (the uptime prober and the status pages).
 * Workers Logs indexes each object's fields, and its OpenTelemetry export sends them on as log
 * attributes, so every line carries the service and deployed version for filtering in Orvo.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';
type LogAttributes = Record<string, string | number | boolean | null | undefined>;

type WorkerLogger = {
  [Level in LogLevel]: (message: string, attributes?: LogAttributes) => void;
};

const errorAttributes = (error: unknown): LogAttributes =>
  error instanceof Error
    ? { 'error.type': error.name, 'error.message': error.message }
    : { 'error.message': String(error) };

const createWorkerLogger = (
  base: { service: string; version?: string } & LogAttributes,
  sink: Pick<Console, LogLevel> = console
): WorkerLogger => {
  const write =
    (level: LogLevel) =>
    (message: string, attributes: LogAttributes = {}) => {
      sink[level]({
        message,
        level,
        'service.name': base.service,
        'service.version': base.version ?? 'dev',
        ...Object.fromEntries(
          Object.entries(base).filter(([key]) => key !== 'service' && key !== 'version')
        ),
        ...attributes
      });
    };
  return { debug: write('debug'), info: write('info'), warn: write('warn'), error: write('error') };
};

/** Logs nothing; the default where a logger is optional, such as in tests. */
const silentWorkerLogger: WorkerLogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {}
};

export { createWorkerLogger, errorAttributes, silentWorkerLogger };
export type { LogAttributes, WorkerLogger };
