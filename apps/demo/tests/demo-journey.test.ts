import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCorrelatedLogHref,
  getDeploymentDetailPageData,
  getDeploymentsPageData,
  getLogsPageData,
  getHomePageData,
  getTraceDetailPageData,
  getTracesPageData
} from '../src/fixtures/demo-data';
import { timeFilterPresets } from '@app/lib/core/time-filter';
import { getDemoQuestions, getScoutAnswer } from '../src/scout/answers';
import { replyParts, SIGN_UP_TOOL } from '../src/scout/conversations';
import { isDemoLimit } from '../src/sign-up';
import { getUnsupportedReason, goto, replaceState } from '../src/stubs/app-navigation';
import { page, syncInitialDemoLocation, toHistoryState } from '../src/stubs/app-state.svelte';
import { navigationPages, scoutSuggestions } from '../src/stubs/navigation-catalog';
import {
  createDashboardCommand,
  getDeploymentComparisonQuery,
  resolveIncidentCommand,
  resolveScoutNavigation
} from '../src/stubs/remote';

// Navigation contracts do not render the toaster; browser checks cover its UI.
vi.mock('@repo/components/ui/sonner', () => ({ toast: { info: vi.fn() } }));

describe('Orvo static interactive demo contracts', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/a/app_orvo/home');
    syncInitialDemoLocation();
  });

  it('reconciles home -> v2.14.3 before/after -> version-filtered traces -> checkout pool span -> trace_id filtered logs', async () => {
    const home = getHomePageData(new URL('https://demo.orvo.sh/a/app_orvo/home?preset=last_hour'));
    expect(home.traceMetrics.summary.errorRate).toBeGreaterThan(0.008);
    expect(home.traceMetrics.summary.errorRate).toBeLessThan(0.018);
    expect(home.deploymentMarkers.some((m) => m.id === 'dep_v2_14_3')).toBe(true);
    // Chart buckets contain realistic non-flat variance
    const uniqueErrors = new Set(home.traceMetrics.buckets.map((b) => b.errorRate.toFixed(5)));
    expect(uniqueErrors.size).toBeGreaterThan(20);

    const depDetail = getDeploymentDetailPageData(
      'dep_v2_14_3',
      new URL('https://demo.orvo.sh/a/app_orvo/deployments/dep_v2_14_3')
    );
    expect(depDetail.comparison.errorRate.before).toBe(0.42);
    expect(depDetail.comparison.errorRate.after).toBe(2.38);
    expect(depDetail.comparison.explore.traceVersionFilter).toEqual({
      attribute: 'resource.service.version',
      value: 'v2.14.3'
    });

    const widerWindow = await getDeploymentComparisonQuery({
      id: 'dep_v2_14_3',
      window: '1h'
    }).run();
    expect(widerWindow.success).toBe(true);
    expect(widerWindow.data.isPartialWindow).toBe(true);

    // Genuine version filter distinguishes v2.14.3 regression from v2.14.2 healthy baseline
    const v2143Url = new URL('https://demo.orvo.sh/a/app_orvo/traces');
    v2143Url.searchParams.append(
      'filter',
      JSON.stringify({
        attribute: 'resource.service.version',
        operator: 'eq',
        value: 'v2.14.3'
      })
    );
    v2143Url.searchParams.append(
      'filter',
      JSON.stringify({
        attribute: 'trace.status',
        operator: 'eq',
        value: 'error'
      })
    );
    expect(getTracesPageData(v2143Url).traces.map((t) => t.id)).toContain(
      '8f3a9c2e7b104d65a1f092bc4e836d70'
    );

    const v2142Url = new URL('https://demo.orvo.sh/a/app_orvo/traces');
    v2142Url.searchParams.append(
      'filter',
      JSON.stringify({
        attribute: 'resource.service.version',
        operator: 'eq',
        value: 'v2.14.2'
      })
    );
    const v2142Traces = getTracesPageData(v2142Url).traces;
    expect(v2142Traces.length).toBeGreaterThan(0);
    expect(v2142Traces.every((t) => t.error_count === 0)).toBe(true);

    // Pool span uses genuine product attributes only (no fake link prefix)
    const traceDetail = getTraceDetailPageData('8f3a9c2e7b104d65a1f092bc4e836d70');
    const poolSpan = traceDetail.spans.find((s) => s.span_id === 'pool');
    expect(poolSpan).toBeDefined();
    expect(poolSpan!.span_attributes['db.pool.active']).toBe('20');
    expect(poolSpan!.span_attributes['correlated.log']).toBeUndefined();

    // Filtering logs by real `trace_id = 8f3a9c2e7b104d65a1f092bc4e836d70` returns correlated logs with reverse `trace_id`
    const logsUrl = new URL('https://demo.orvo.sh/a/app_orvo/logs');
    logsUrl.searchParams.append(
      'filter',
      JSON.stringify({
        attribute: 'trace_id',
        operator: 'eq',
        value: '8f3a9c2e7b104d65a1f092bc4e836d70'
      })
    );
    logsUrl.searchParams.set('log', 'cartlane-003');
    const logsPage = getLogsPageData(logsUrl);
    expect(logsPage.logs.length).toBeGreaterThan(0);
    expect(logsPage.logs.every((l) => l.trace_id === '8f3a9c2e7b104d65a1f092bc4e836d70')).toBe(
      true
    );
    expect(logsPage.selectedLog?.id).toBe('cartlane-003');
    expect(logsPage.selectedLog?.trace_id).toBe('8f3a9c2e7b104d65a1f092bc4e836d70');
  });

  it('keeps the retained sample bounded and reconciles trace, span, log and histogram evidence', () => {
    const traces = getTracesPageData(new URL('https://demo.orvo.sh/a/app_orvo/traces')).traces;
    expect(traces.length).toBe(167); // One staging request is outside the default hour.
    expect(new Set(traces.map((trace) => trace.id)).size).toBe(traces.length);
    const featured = traces.find((trace) => trace.id === '8f3a9c2e7b104d65a1f092bc4e836d70')!;
    const logsUrl = new URL(buildCorrelatedLogHref(featured.id), 'https://demo.orvo.sh');
    const correlated = getLogsPageData(logsUrl);
    expect(correlated.time.kind).toBe('range');
    expect(correlated.logs).toHaveLength(8);
    expect(
      correlated.logs
        .filter((log) => ['INFO', 'DEBUG'].includes(log.severity_text))
        .every((log) => log.log_attributes['event.name'] !== 'checkout.failed')
    ).toBe(true);
    expect(
      correlated.logs.find((log) => log.id === 'cartlane-003')?.log_attributes['error.type']
    ).toBe('PoolAcquireTimeout');

    expect(correlated.volumeBuckets.reduce((sum, bucket) => sum + bucket.total, 0)).toBe(8);
    expect(correlated.logs.map((log) => log.service_name)).toEqual(
      expect.arrayContaining([
        'checkout-api',
        'payments-service',
        'inventory-service',
        'cart-service',
        'shipping-service'
      ])
    );
    expect(correlated.logs.map((log) => log.timestamp)).toEqual(
      correlated.logs.map((log) => log.timestamp).sort()
    );
    const allLogs = getLogsPageData(new URL('https://demo.orvo.sh/a/app_orvo/logs'));
    expect(allLogs.logs.length).toBeLessThan(700);
    expect(allLogs.volumeBuckets.filter((bucket) => bucket.total > 0).length).toBeGreaterThan(35);
    for (const trace of traces) {
      const spans = getTraceDetailPageData(trace.id).spans;
      expect(spans).toHaveLength(trace.span_count);
      expect(spans.filter((span) => span.status_code === 2)).toHaveLength(trace.error_count);
      for (const span of spans) {
        expect(span.trace_id).toBe(trace.id);
        expect(span.resource_attributes['service.name']).toBe(span.service_name);
        expect(Date.parse(span.end_time) - Date.parse(span.start_time)).toBe(
          span.duration_ns / 1_000_000
        );
        const parent = spans.find((candidate) => candidate.span_id === span.parent_span_id);
        if (parent) {
          expect(Date.parse(span.start_time)).toBeGreaterThanOrEqual(Date.parse(parent.start_time));
          expect(Date.parse(span.end_time)).toBeLessThanOrEqual(Date.parse(parent.end_time));
        }
      }
      const logs = getLogsPageData(
        new URL(buildCorrelatedLogHref(trace.id), 'https://demo.orvo.sh')
      ).logs;
      expect(logs.length).toBeGreaterThan(0);
      for (const log of logs) {
        expect(log.trace_id).toBe(trace.id);
        const owningSpan = spans.find((span) => span.span_id === log.span_id);
        expect(owningSpan).toBeDefined();
        expect(log.service_name).toBe(owningSpan!.service_name);
        expect(log.resource_attributes['service.version']).toBe(
          owningSpan!.resource_attributes['service.version']
        );
      }
    }
  });

  it('serializes History pushState/replaceState without Svelte proxies and excludes uptime/status/mutations', async () => {
    await goto('/a/app_orvo/deployments/dep_v2_14_3', {
      state: { from: 'home' }
    });
    expect(window.location.pathname).toBe('/a/app_orvo/deployments/dep_v2_14_3');
    expect(() => structuredClone(window.history.state)).not.toThrow();

    replaceState('/a/app_orvo/deployments/dep_v2_14_3?window=1h', page.state);
    expect(window.location.search).toBe('?window=1h');
    const onSameRouteNavigation = vi.fn();
    window.addEventListener('popstate', onSameRouteNavigation);
    await goto('/a/app_orvo/deployments/dep_v2_14_3?window=30m', {
      state: { from: 'home' }
    });
    expect(onSameRouteNavigation).toHaveBeenCalledOnce();
    expect(window.history.state).toEqual({ from: 'home' });
    window.removeEventListener('popstate', onSameRouteNavigation);
    expect(() => structuredClone(toHistoryState(page.state))).not.toThrow();

    const paths = navigationPages.map((p) => p.path);
    expect(paths).not.toContain('uptime');
    expect(paths).not.toContain('status-pages');
    expect(getUnsupportedReason(new URL('https://demo.orvo.sh/a/app_orvo/uptime'))).toSatisfy(
      isDemoLimit
    );

    expect(getTracesPageData(new URL('https://demo.orvo.sh/a/app_orvo/traces?live=1')).live).toBe(
      false
    );
    expect(getLogsPageData(new URL('https://demo.orvo.sh/a/app_orvo/logs?live=true')).live).toBe(
      false
    );
    // Writes fail with a message the toast turns into a sign-up prompt.
    for (const command of [createDashboardCommand, resolveIncidentCommand]) {
      const result = await command();
      expect(result.success).toBe(false);
      expect(result.error).toSatisfy(isDemoLimit);
    }
  });

  it('answers every question Home suggests, at every time range', () => {
    for (const preset of timeFilterPresets) {
      const questions = getDemoQuestions(preset);
      expect(questions).toHaveLength(3);
      for (const question of questions) expect(getScoutAnswer(question), question).not.toBeNull();
    }
  });

  it('links answers only to records that exist', () => {
    const deployments = new Set(
      getDeploymentsPageData(
        new URL('https://demo.orvo.sh/a/app_orvo/deployments?preset=last_7_days')
      ).deployments.map(({ id }) => id)
    );
    const text = [
      ...getDemoQuestions(),
      'What changed in the last 24 hours?',
      'What makes checkout-api take 284ms at p95?'
    ]
      .map((question) => getScoutAnswer(question)!.text)
      .join('\n');
    const links = [...text.matchAll(/orvo:\/\/(trace|deployment)\/([^)]+)\)/g)];
    expect(links.length).toBeGreaterThan(5);
    for (const [, kind, id] of links)
      if (kind === 'trace') expect(getTraceDetailPageData(id!).spans.length).toBeGreaterThan(0);
      else expect(deployments).toContain(id);
  });

  it('answers anything else with the sign-up reply', () => {
    for (const prompt of [
      'hello',
      'Why is billing slow?',
      'What changed in the last 24 hours in billing?'
    ]) {
      const answer = getScoutAnswer(prompt);
      expect(answer).toBeNull();
      expect(
        replyParts(answer, 'reply').some(
          (part) => part.type === 'dynamic-tool' && part.toolName === SIGN_UP_TOOL
        )
      ).toBe(true);
    }
  });

  it('opens a real view for every Scout suggestion in Find', async () => {
    for (const text of scoutSuggestions) {
      const result = await resolveScoutNavigation({ text });
      if (!result.success) throw new Error(`No destination for ${text}`);
      const url = new URL(result.data.href, 'https://demo.orvo.sh');
      expect(getUnsupportedReason(url)).toBeNull();
      if (url.pathname.endsWith('/traces'))
        expect(getTracesPageData(url).traces.length).toBeGreaterThan(0);
    }
    expect((await resolveScoutNavigation({ text: 'anything' })).success).toBe(false);
  });
});
