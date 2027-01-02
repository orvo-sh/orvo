import { describe, expect, it } from 'vitest';

import { classifyError, runCheck, statusMatches, type UptimeTarget } from '../src';

const target = (overrides: Partial<UptimeTarget> = {}): UptimeTarget => ({
  id: 'upm_1',
  revision: 3,
  intervalSeconds: 60,
  timeoutMs: 5000,
  request: { method: 'GET', url: 'https://example.com/health', followRedirects: true },
  expect: { status: ['200-299'], keyword: null },
  ...overrides
});

const respond = (body: string, init: ResponseInit = {}) => new Response(body, init);

describe('statusMatches', () => {
  it('matches single codes and inclusive ranges', () => {
    expect(statusMatches(204, ['204'])).toBe(true);
    expect(statusMatches(200, ['200-299'])).toBe(true);
    expect(statusMatches(299, ['200-299'])).toBe(true);
    expect(statusMatches(301, ['200-299'])).toBe(false);
    expect(statusMatches(404, ['200-299', '404'])).toBe(true);
  });
});

describe('classifyError', () => {
  it('names the failure from Workers messages and Node codes', () => {
    expect(classifyError(new Error('DNS lookup failed'))).toBe('dns');
    expect(
      classifyError(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }))
    ).toBe('dns');
    expect(classifyError(new Error('TLS handshake failed'))).toBe('tls');
    expect(classifyError(new DOMException('The operation timed out.', 'TimeoutError'))).toBe(
      'timeout'
    );
    expect(classifyError(new Error('Network connection lost.'))).toBe('connect');
  });
});

describe('runCheck', () => {
  it('reports a passing check with its status and attempt count', async () => {
    const result = await runCheck(target(), {
      scheduledAt: Date.parse('2026-12-31T10:00:00Z'),
      fetch: async () => respond('ok', { status: 200 })
    });
    expect(result).toMatchObject({
      monitorId: 'upm_1',
      revision: 3,
      ok: true,
      statusCode: 200,
      error: null,
      attempts: 1
    });
  });

  it('retries a failure once, and reports the second attempt', async () => {
    let calls = 0;
    const result = await runCheck(target(), {
      scheduledAt: Date.now(),
      fetch: async () =>
        ++calls === 1 ? respond('', { status: 503 }) : respond('ok', { status: 200 })
    });
    expect(calls).toBe(2);
    expect(result).toMatchObject({ ok: true, attempts: 2 });
  });

  it('never retries a POST', async () => {
    let calls = 0;
    const result = await runCheck(
      target({
        request: { method: 'POST', url: 'https://example.com/hook', followRedirects: false }
      }),
      {
        scheduledAt: Date.now(),
        fetch: async () => {
          calls += 1;
          return respond('', { status: 500 });
        }
      }
    );
    expect(calls).toBe(1);
    expect(result).toMatchObject({ ok: false, error: 'status', statusCode: 500, attempts: 1 });
  });

  it('skips the retry when it could run past the next check', async () => {
    let calls = 0;
    await runCheck(target(), {
      scheduledAt: Date.now() - 58_000,
      fetch: async () => {
        calls += 1;
        return respond('', { status: 500 });
      }
    });
    expect(calls).toBe(1);
  });

  it('checks keywords in both modes', async () => {
    const contains = target({
      expect: { status: ['200'], keyword: { text: '"ok":true', mode: 'contains' } }
    });
    const absent = target({
      expect: { status: ['200'], keyword: { text: 'maintenance', mode: 'absent' } }
    });
    const body = () => respond('{"ok":true}', { status: 200 });

    expect(
      (await runCheck(contains, { scheduledAt: Date.now(), fetch: async () => body() })).ok
    ).toBe(true);
    expect(
      (await runCheck(absent, { scheduledAt: Date.now(), fetch: async () => body() })).ok
    ).toBe(true);
    const down = await runCheck(contains, {
      scheduledAt: Date.now(),
      fetch: async () => respond('nope', { status: 200 })
    });
    expect(down).toMatchObject({ ok: false, error: 'keyword' });
  });

  it('follows redirects and counts them', async () => {
    const result = await runCheck(target(), {
      scheduledAt: Date.now(),
      fetch: async (url) =>
        url.endsWith('/health')
          ? respond('', { status: 301, headers: { location: '/healthz' } })
          : respond('ok', { status: 200 })
    });
    expect(result).toMatchObject({ ok: true, redirects: 1, statusCode: 200 });
  });

  it('treats a redirect as the answer when following is off', async () => {
    const result = await runCheck(
      target({
        request: { method: 'GET', url: 'https://example.com/health', followRedirects: false }
      }),
      {
        scheduledAt: Date.now(),
        fetch: async () => respond('', { status: 302, headers: { location: '/login' } })
      }
    );
    expect(result).toMatchObject({ ok: false, statusCode: 302, error: 'status', redirects: 0 });
  });

  it('turns a thrown fetch into a categorised failure instead of throwing', async () => {
    const result = await runCheck(target(), {
      scheduledAt: Date.now(),
      fetch: async () => {
        throw new Error('DNS lookup failed');
      }
    });
    expect(result).toMatchObject({ ok: false, statusCode: null, error: 'dns', attempts: 2 });
  });
});
