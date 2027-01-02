import {
  errorAttributes,
  silentWorkerLogger,
  uptimeTargetsResponseSchema,
  type UptimeResultsBatch,
  type UptimeTarget,
  type WorkerLogger
} from '@repo/uptime-core';

type TargetsAnswer =
  | { kind: 'unchanged' }
  | { kind: 'changed'; etag: string | null; targets: UptimeTarget[] }
  | { kind: 'failed'; status: number | null };

type PostAnswer = 'accepted' | 'rejected' | 'retry';

const ingestClient = (config: {
  ingestUrl: string;
  token: string;
  fetch?: typeof fetch;
  log?: WorkerLogger;
}) => {
  const send = config.fetch ?? fetch;
  const log = config.log ?? silentWorkerLogger;
  const url = (path: string) => new URL(path, config.ingestUrl).toString();
  const auth = { authorization: `Bearer ${config.token}` };

  /** The target list, or `unchanged` when the ETag still matches. */
  const getTargets = async (etag: string | null): Promise<TargetsAnswer> => {
    try {
      const response = await send(url('/v1/uptime/targets'), {
        headers: {
          ...auth,
          accept: 'application/json',
          ...(etag ? { 'if-none-match': etag } : {})
        },
        signal: AbortSignal.timeout(10_000)
      });
      if (response.status === 304) return { kind: 'unchanged' };
      if (!response.ok) {
        log.warn('uptime-prober: target refresh failed', { 'http.status_code': response.status });
        return { kind: 'failed', status: response.status };
      }
      const parsed = uptimeTargetsResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        log.error("uptime-prober: ingest sent targets this prober can't read", {
          'http.status_code': response.status,
          issue: parsed.error.issues[0]?.message
        });
        return { kind: 'failed', status: response.status };
      }
      return { kind: 'changed', etag: response.headers.get('etag'), targets: parsed.data.targets };
    } catch (error) {
      log.warn('uptime-prober: ingest unreachable for targets', errorAttributes(error));
      return { kind: 'failed', status: null };
    }
  };

  /**
   * `rejected` means ingest will never take this batch (it is malformed), so keeping it would
   * block the queue. Auth failures and outages are `retry`: the results are still good.
   */
  const postResults = async (body: string): Promise<PostAnswer> => {
    try {
      const response = await send(url('/v1/uptime/results'), {
        method: 'POST',
        headers: { ...auth, 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(15_000)
      });
      if (response.ok) return 'accepted';
      if (response.status === 400 || response.status === 413 || response.status === 422) {
        // The batch is dropped: this is data loss, so it is an error, not a warning.
        log.error('uptime-prober: ingest rejected a results batch', {
          'http.status_code': response.status,
          bytes: body.length
        });
        return 'rejected';
      }
      log.warn('uptime-prober: results not accepted, will retry', {
        'http.status_code': response.status
      });
      return 'retry';
    } catch (error) {
      log.warn('uptime-prober: ingest unreachable for results', errorAttributes(error));
      return 'retry';
    }
  };

  return { getTargets, postResults };
};

type IngestClient = ReturnType<typeof ingestClient>;

export { ingestClient };
export type { IngestClient, PostAnswer, TargetsAnswer, UptimeResultsBatch };
