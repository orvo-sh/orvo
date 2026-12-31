import type { UptimeCheckResult, UptimeErrorCategory, UptimeTarget } from './schema';

/** Keyword checks read at most this much of a body; the rest is never downloaded. */
const MAX_BODY_BYTES = 64 * 1024;
const MAX_REDIRECTS = 5;
const USER_AGENT = 'OrvoUptime/1.0 (+https://orvo.sh/uptime)';

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

type AttemptOutcome = {
  ok: boolean;
  statusCode: number | null;
  durationMs: number;
  error: UptimeErrorCategory | null;
  redirects: number;
  bytes: number;
};

const statusMatches = (status: number, specs: string[]) =>
  specs.some((spec) => {
    const [from, to] = spec.split('-').map(Number);
    return to === undefined ? status === from : status >= from! && status <= to;
  });

/** Maps a thrown fetch error to a category, from the Workers runtime's messages or Node's error codes. */
const classifyError = (error: unknown): UptimeErrorCategory => {
  const cause = (error as { cause?: { code?: string } })?.cause;
  const text = `${(error as Error)?.name ?? ''} ${(error as Error)?.message ?? ''} ${cause?.code ?? ''}`;
  if (/timeout|timed out|aborted/iu.test(text)) return 'timeout';
  if (/dns|ENOTFOUND|EAI_AGAIN|name.*resolv/iu.test(text)) return 'dns';
  if (/tls|ssl|cert|handshake/iu.test(text)) return 'tls';
  return 'connect';
};

/** Reads up to `limit` bytes and cancels the rest of the stream. */
const readCapped = async (response: Response, limit: number) => {
  if (!response.body) return { text: '', bytes: 0 };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (bytes < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    bytes += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const joined = new Uint8Array(Math.min(bytes, limit));
  let offset = 0;
  for (const chunk of chunks) {
    const slice = chunk.subarray(0, joined.byteLength - offset);
    joined.set(slice, offset);
    offset += slice.byteLength;
    if (offset >= joined.byteLength) break;
  }
  return { text: new TextDecoder().decode(joined), bytes: joined.byteLength };
};

const attempt = async (
  target: UptimeTarget,
  fetcher: Fetch,
  now: () => number
): Promise<AttemptOutcome> => {
  const startedAt = now();
  const signal = AbortSignal.timeout(target.timeoutMs);
  let url = target.request.url;
  let redirects = 0;
  try {
    let response: Response;
    for (;;) {
      response = await fetcher(url, {
        method: target.request.method,
        redirect: 'manual',
        signal,
        headers: { 'user-agent': USER_AGENT, accept: '*/*' }
      });
      const location = response.headers.get('location');
      const isRedirect = response.status >= 300 && response.status < 400 && location !== null;
      if (!isRedirect || !target.request.followRedirects || redirects >= MAX_REDIRECTS) break;
      await response.body?.cancel().catch(() => undefined);
      url = new URL(location, url).toString();
      redirects += 1;
    }

    const statusOk = statusMatches(response.status, target.expect.status);
    const keyword = target.expect.keyword;
    let bytes = Number(response.headers.get('content-length') ?? 0) || 0;
    let keywordOk = true;
    if (keyword && statusOk && target.request.method !== 'HEAD') {
      const body = await readCapped(response, MAX_BODY_BYTES);
      bytes = body.bytes;
      const found = body.text.includes(keyword.text);
      keywordOk = keyword.mode === 'contains' ? found : !found;
    } else {
      await response.body?.cancel().catch(() => undefined);
    }

    return {
      ok: statusOk && keywordOk,
      statusCode: response.status,
      durationMs: Math.max(0, Math.round(now() - startedAt)),
      error: !statusOk ? 'status' : !keywordOk ? 'keyword' : null,
      redirects,
      bytes
    };
  } catch (error) {
    return {
      ok: false,
      statusCode: null,
      durationMs: Math.max(0, Math.round(now() - startedAt)),
      error: signal.aborted ? 'timeout' : classifyError(error),
      redirects,
      bytes: 0
    };
  }
};

/**
 * Runs one monitor. A failure is retried once at once, to absorb a lost packet on a fresh
 * connection, unless the request is a POST (the target may already have changed state) or a
 * retry could run past the next scheduled check. Never throws: a down target is `ok: false`.
 */
const runCheck = async (
  target: UptimeTarget,
  options: { scheduledAt: number; fetch?: Fetch; now?: () => number }
): Promise<UptimeCheckResult> => {
  const fetcher = options.fetch ?? ((input, init) => fetch(input, init));
  const now = options.now ?? Date.now;
  const startedAt = now();

  let outcome = await attempt(target, fetcher, now);
  let attempts = 1;
  const nextCheckAt = options.scheduledAt + target.intervalSeconds * 1000;
  const retryFits = now() + target.timeoutMs < nextCheckAt;
  if (!outcome.ok && target.request.method !== 'POST' && retryFits) {
    outcome = await attempt(target, fetcher, now);
    attempts = 2;
  }

  return {
    monitorId: target.id,
    revision: target.revision,
    scheduledAt: new Date(options.scheduledAt).toISOString(),
    startedAt: new Date(startedAt).toISOString(),
    ok: outcome.ok,
    statusCode: outcome.statusCode,
    durationMs: outcome.durationMs,
    error: outcome.error,
    attempts,
    redirects: outcome.redirects,
    bytes: outcome.bytes
  };
};

export { classifyError, MAX_BODY_BYTES, runCheck, statusMatches, USER_AGENT };
